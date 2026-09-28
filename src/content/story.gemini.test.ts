import { describe, expect, it } from "vitest";
import { detect } from "@core/detector";
import { sanitize } from "@core/sanitizer";
import { hmacTokenProvider, importHmacKey } from "@core/tokenizer/hmac";
import { geminiAdapter } from "@browser/adapters/gemini";
import { STORY, STORY_MUST_SURVIVE, STORY_SECRETS } from "../core/sanitizer/story.fixture";
import { finalScanFindsResidualSecret } from "./finalScan";
import { protectBody, type ProtectDeps } from "./protectBody";

// "Story mode" replayed through Gemini's actual wire format: the realistic
// family KYC / tax / bank prompt, wrapped exactly the way Gemini sends it
// (form field -> JSON string -> positional array), pushed through the same
// decode -> detect -> sanitize -> final scan -> re-encode path the browser runs.

const PATH = "/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate";

function toGeminiBody(prompt: string): string {
  const inner = [[prompt, 0, null, null, null, null, 0], ["en-US"], ["", "", ""], "opaque-session-token", "51b8c1c87d8c", null, [1], 1];
  return "f.req=" + encodeURIComponent(JSON.stringify([null, JSON.stringify(inner)])) + "&";
}

function decodeWire(body: string): { inner: unknown[]; prompt: string } {
  const outer = JSON.parse(decodeURIComponent(body.slice("f.req=".length, -1)));
  const inner = JSON.parse(outer[1]) as unknown[];
  return { inner, prompt: (inner[0] as string[])[0] as string };
}

async function runStoryThroughGemini() {
  const key = await importHmacKey(new Uint8Array(32).fill(7));
  const getSuffix = hmacTokenProvider(key);
  const blocked: string[] = [];

  // Mirrors isolated-world.ts's handleSanitizeRequest.
  const deps: ProtectDeps = {
    requestSanitize: (texts) =>
      Promise.all(
        texts.map(async (text) => {
          const detections = detect(text);
          if (detections.length === 0) return text;
          return (await sanitize(text, detections, getSuffix)).sanitizedText;
        })
      ),
    blockedUntilOverride: async (reason) => {
      blocked.push(reason);
    },
    finalScan: finalScanFindsResidualSecret
  };

  const original = toGeminiBody(STORY);
  const result = await protectBody(geminiAdapter, PATH, { text: original, wasGzipped: false }, deps);
  return { original, result, blocked };
}

describe("story mode through the Gemini adapter", () => {
  it("produces a rewritten body and never blocks the send", async () => {
    const { result, blocked } = await runStoryThroughGemini();
    expect(blocked).toEqual([]);
    expect(result).not.toBeNull();
  });

  it("no raw sensitive value survives anywhere in the request that would leave the browser", async () => {
    const { result } = await runStoryThroughGemini();
    const wire = result!.text;
    const everywhere = wire + "\n" + decodeURIComponent(wire) + "\n" + decodeWire(wire).prompt;

    for (const { value } of STORY_SECRETS) {
      expect(everywhere, `"${value}" leaked into the Gemini request`).not.toContain(value);
    }
    expect(everywhere.toLowerCase()).not.toContain("abcde1234f");
    expect(everywhere).not.toContain("१२३४");
    const digitsOnly = decodeWire(wire).prompt.replace(/[\s-]/g, "");
    for (const compact of ["123456789012", "234567890123", "987654321012", "50100123456789", "30123456789", "0012345678901234"]) {
      expect(digitsOnly, `compact form ${compact} leaked`).not.toContain(compact);
    }
  });

  it("emits every expected token family, once per value", async () => {
    const { result } = await runStoryThroughGemini();
    const { prompt } = decodeWire(result!.text);
    const count = (re: RegExp) => (prompt.match(re) ?? []).length;
    expect(count(/<PAN_[0-9a-f]{8}>/g)).toBe(3);
    expect(count(/<AADHAAR_[0-9a-f]{8}>/g)).toBe(5);
    expect(count(/<BANK_ACCOUNT_[0-9a-f]{8}>/g)).toBe(3);
    expect(count(/<PHONE_[0-9a-f]{8}>/g)).toBe(1);
    expect(count(/<EMAIL_[0-9a-f]{8}>/g)).toBe(1);
    expect(count(/<PERSON_NAME_[0-9a-f]{8}>/g)).toBe(1);
  });

  it("leaves everything that isn't sensitive exactly as written, including the multi-line layout", async () => {
    const { result } = await runStoryThroughGemini();
    const { prompt } = decodeWire(result!.text);
    for (const phrase of STORY_MUST_SURVIVE) {
      expect(prompt, `"${phrase}" was altered`).toContain(phrase);
    }
    expect(prompt.split("\n").length).toBe(STORY.split("\n").length);
  });

  it("changes nothing in the request except the prompt text", async () => {
    const { original, result } = await runStoryThroughGemini();
    const before = decodeWire(original).inner;
    const after = decodeWire(result!.text).inner;
    expect(after.slice(1)).toEqual(before.slice(1));
    expect((after[0] as unknown[]).slice(1)).toEqual((before[0] as unknown[]).slice(1));
    expect(result!.text.endsWith("&")).toBe(true);
  });

  it("the sanitized prompt passes the final outbound scan", async () => {
    const { result } = await runStoryThroughGemini();
    expect(finalScanFindsResidualSecret([decodeWire(result!.text).prompt])).toBe(false);
  });
});
