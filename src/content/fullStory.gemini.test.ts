import { describe, expect, it } from "vitest";
import { detect } from "@core/detector";
import { sanitize } from "@core/sanitizer";
import { hmacTokenProvider, importHmacKey } from "@core/tokenizer/hmac";
import { geminiAdapter } from "@browser/adapters/gemini";
import { FULL_STORY, FULL_STORY_MUST_SURVIVE, FULL_STORY_SECRETS } from "../core/sanitizer/story.fixture";
import { finalScanFindsResidualSecret } from "./finalScan";
import { protectBody, type ProtectDeps } from "./protectBody";

// The all-types story replayed through Gemini's actual wire format (form field
// -> JSON string -> positional array), exactly the way the extension handles it.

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

async function run() {
  const key = await importHmacKey(new Uint8Array(32).fill(7));
  const getSuffix = hmacTokenProvider(key);
  const blocked: string[] = [];
  const deps: ProtectDeps = {
    requestSanitize: (texts) =>
      Promise.all(
        texts.map(async (text) => {
          const detections = detect(text);
          return detections.length === 0 ? text : (await sanitize(text, detections, getSuffix)).sanitizedText;
        })
      ),
    blockedUntilOverride: async (reason) => {
      blocked.push(reason);
    },
    finalScan: finalScanFindsResidualSecret
  };
  const original = toGeminiBody(FULL_STORY);
  const result = await protectBody(geminiAdapter, PATH, { text: original, wasGzipped: false }, deps);
  return { original, result, blocked };
}

describe("full story (all fourteen data types) through the Gemini adapter", () => {
  it("produces a rewritten body and never blocks the send", async () => {
    const { result, blocked } = await run();
    expect(blocked).toEqual([]);
    expect(result).not.toBeNull();
  });

  it("no sensitive value survives anywhere in the request that would leave the browser", async () => {
    const { result } = await run();
    const wire = result!.text;
    const everywhere = wire + "\n" + decodeURIComponent(wire) + "\n" + decodeWire(wire).prompt;
    for (const { value } of FULL_STORY_SECRETS) {
      expect(everywhere, `"${value}" leaked into the Gemini request`).not.toContain(value);
    }
  });

  it("keeps everything that isn't sensitive, and the multi-line layout", async () => {
    const { result } = await run();
    const { prompt } = decodeWire(result!.text);
    for (const phrase of FULL_STORY_MUST_SURVIVE) {
      expect(prompt, `"${phrase}" was altered`).toContain(phrase);
    }
    expect(prompt.split("\n").length).toBe(FULL_STORY.split("\n").length);
  });

  it("changes nothing in the request except the prompt text, and the sanitized prompt passes the final scan", async () => {
    const { original, result } = await run();
    const before = decodeWire(original).inner;
    const after = decodeWire(result!.text).inner;
    expect(after.slice(1)).toEqual(before.slice(1));
    expect((after[0] as unknown[]).slice(1)).toEqual((before[0] as unknown[]).slice(1));
    expect(finalScanFindsResidualSecret([decodeWire(result!.text).prompt])).toBe(false);
  });
});
