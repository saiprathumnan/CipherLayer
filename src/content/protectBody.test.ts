import { describe, expect, it, vi } from "vitest";
import { chatgptAdapter } from "@browser/adapters/chatgpt";
import { geminiAdapter } from "@browser/adapters/gemini";
import { compressGzip } from "./gzip";
import { protectBody, readBodyInit, SanitizeFailure, type ProtectDeps } from "./protectBody";

const GEMINI_PATH = "/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate";

function geminiBody(prompt: string): string {
  const inner = [[prompt, 0, null, null, null, null, 0], ["en-US"], ["", "", ""], "opaque-token", 1];
  return "f.req=" + encodeURIComponent(JSON.stringify([null, JSON.stringify(inner)])) + "&";
}

function promptOf(geminiWireBody: string): string {
  const outer = JSON.parse(decodeURIComponent(geminiWireBody.slice("f.req=".length, -1)));
  return JSON.parse(outer[1])[0][0];
}

function makeDeps(overrides: Partial<ProtectDeps> = {}): ProtectDeps & {
  blocked: ReturnType<typeof vi.fn>;
  sanitize: ReturnType<typeof vi.fn>;
} {
  const sanitize = vi.fn(async (texts: string[]) => texts.map((t) => t.replace("ABCDE1234F", "<PAN_a83f2c>")));
  const blocked = vi.fn(async () => {});
  return {
    requestSanitize: sanitize,
    blockedUntilOverride: blocked,
    finalScan: () => false,
    ...overrides,
    sanitize,
    blocked
  };
}

describe("protectBody — Gemini (form-encoded, JSON-in-JSON)", () => {
  it("sanitizes the prompt and returns a well-formed rewritten body", async () => {
    const deps = makeDeps();
    const result = await protectBody(
      geminiAdapter,
      GEMINI_PATH,
      { text: geminiBody("My PAN is ABCDE1234F."), wasGzipped: false },
      deps
    );

    expect(result).not.toBeNull();
    expect(promptOf(result!.text)).toBe("My PAN is <PAN_a83f2c>.");
    expect(result!.text).not.toContain("ABCDE1234F");
    expect(deps.sanitize).toHaveBeenCalledWith(["My PAN is ABCDE1234F."]);
    expect(deps.blocked).not.toHaveBeenCalled();
  });

  it("leaves a body with nothing sensitive semantically unchanged", async () => {
    const original = geminiBody("just saying hello");
    const result = await protectBody(geminiAdapter, GEMINI_PATH, { text: original, wasGzipped: false }, makeDeps());
    expect(result?.text).toBe(original);
  });

  it("fails closed as schema-mismatch when the body isn't the shape Gemini uses", async () => {
    const deps = makeDeps();
    const result = await protectBody(geminiAdapter, GEMINI_PATH, { text: "unrelated=1&", wasGzipped: false }, deps);
    expect(result).toBeNull();
    expect(deps.blocked).toHaveBeenCalledWith("schema-mismatch");
    expect(deps.sanitize).not.toHaveBeenCalled();
  });

  it("fails closed as schema-mismatch when the prompt has moved out of place", async () => {
    const inner = [[null, ["My PAN is ABCDE1234F"]], ["en-US"]];
    const text = "f.req=" + encodeURIComponent(JSON.stringify([null, JSON.stringify(inner)])) + "&";
    const deps = makeDeps();
    await protectBody(geminiAdapter, GEMINI_PATH, { text, wasGzipped: false }, deps);
    expect(deps.blocked).toHaveBeenCalledWith("schema-mismatch");
  });
});

describe("protectBody — pass-through", () => {
  it("passes a non-JSON body on a JSON provider through untouched, without touching the vault", async () => {
    const deps = makeDeps();
    const result = await protectBody(chatgptAdapter, "/backend-api/other", { text: "not json", wasGzipped: false }, deps);
    expect(result).toBeNull();
    expect(deps.sanitize).not.toHaveBeenCalled();
    expect(deps.blocked).not.toHaveBeenCalled();
  });

  it("passes a JSON body that isn't a conversation request through untouched", async () => {
    const deps = makeDeps();
    const result = await protectBody(
      chatgptAdapter,
      "/backend-api/settings",
      { text: JSON.stringify({ theme: "dark" }), wasGzipped: false },
      deps
    );
    expect(result).toBeNull();
    expect(deps.blocked).not.toHaveBeenCalled();
  });
});

describe("protectBody — fail-closed paths", () => {
  const body = { text: geminiBody("My PAN is ABCDE1234F."), wasGzipped: false };

  it("blocks with the timeout reason and sends the original after an override", async () => {
    const deps = makeDeps({ requestSanitize: async () => Promise.reject(new SanitizeFailure("sanitize-timeout")) });
    expect(await protectBody(geminiAdapter, GEMINI_PATH, body, deps)).toBeNull();
    expect(deps.blocked).toHaveBeenCalledWith("sanitize-timeout");
  });

  it("blocks with sanitize-failed for an explicit isolated-world error", async () => {
    const deps = makeDeps({ requestSanitize: async () => Promise.reject(new SanitizeFailure("sanitize-failed")) });
    expect(await protectBody(geminiAdapter, GEMINI_PATH, body, deps)).toBeNull();
    expect(deps.blocked).toHaveBeenCalledWith("sanitize-failed");
  });

  it("treats an unrecognized sanitize error as sanitize-failed", async () => {
    const deps = makeDeps({ requestSanitize: async () => Promise.reject(new Error("boom")) });
    expect(await protectBody(geminiAdapter, GEMINI_PATH, body, deps)).toBeNull();
    expect(deps.blocked).toHaveBeenCalledWith("sanitize-failed");
  });

  it("on final-scan failure, blocks but still sends the SANITIZED body after override, never the original", async () => {
    const deps = makeDeps({ finalScan: () => true });
    const result = await protectBody(geminiAdapter, GEMINI_PATH, body, deps);
    expect(deps.blocked).toHaveBeenCalledWith("final-scan-failed");
    expect(result).not.toBeNull();
    expect(result!.text).not.toContain("ABCDE1234F");
  });

  it("never rejects: an unexpected exception becomes a block, not an unprotected send", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const throwingAdapter = {
      ...geminiAdapter,
      extractUserTexts: () => {
        throw new Error("adapter bug");
      }
    };
    const deps = makeDeps();
    await expect(protectBody(throwingAdapter, GEMINI_PATH, body, deps)).resolves.toBeNull();
    expect(deps.blocked).toHaveBeenCalledWith("sanitize-failed");
    spy.mockRestore();
  });

  it("does not resolve until the user has overridden a block", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const deps = makeDeps({ requestSanitize: async () => Promise.reject(new SanitizeFailure("sanitize-timeout")) });
    deps.blocked.mockImplementation(() => gate);

    let settled = false;
    const promise = protectBody(geminiAdapter, GEMINI_PATH, body, deps).then(() => (settled = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(settled).toBe(false);

    release();
    await promise;
    expect(settled).toBe(true);
  });
});

describe("protectBody — gzip flag", () => {
  it("carries wasGzipped through so the caller recompresses", async () => {
    const result = await protectBody(
      geminiAdapter,
      GEMINI_PATH,
      { text: geminiBody("hello"), wasGzipped: true },
      makeDeps()
    );
    expect(result?.wasGzipped).toBe(true);
  });
});

describe("readBodyInit", () => {
  it("reads a string as-is", async () => {
    expect(await readBodyInit("abc")).toEqual({ text: "abc", wasGzipped: false, kind: "string" });
  });

  it("gunzips a gzip byte body", async () => {
    const bytes = await compressGzip('{"prompt":"hi"}');
    expect(await readBodyInit(bytes)).toMatchObject({ text: '{"prompt":"hi"}', wasGzipped: true, kind: "bytes" });
  });

  it("returns null for non-gzip binary, null and unsupported types", async () => {
    expect(await readBodyInit(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(await readBodyInit(null)).toBeNull();
    expect(await readBodyInit(undefined)).toBeNull();
    expect(await readBodyInit({ some: "object" })).toBeNull();
  });
});
