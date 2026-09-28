import { describe, expect, it, vi } from "vitest";
import { geminiAdapter } from "@browser/adapters/gemini";
import { encodeBody, protectBody, readBody, type ProtectDeps } from "./protectBody";

// Regression tests for F-02 (a body CipherLayer cannot read must never pass
// through silently on a prompt endpoint), B-03 (a malformed sanitizer answer
// must never leave text raw) and the input-size cap.

const GEMINI_PATH = "/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate";

function geminiBody(prompt: string): string {
  const inner = [[prompt, 0, null, null, null, null, 0], ["en-US"], ["", "", ""], "opaque-token", 1];
  return "f.req=" + encodeURIComponent(JSON.stringify([null, JSON.stringify(inner)])) + "&";
}

function makeDeps(overrides: Partial<ProtectDeps> = {}) {
  const sanitize = vi.fn(async (texts: string[]) => texts.map((t) => t.replace("ABCDE1234F", "<PAN_a83f2c>")));
  const blocked = vi.fn(async () => {});
  const deps: ProtectDeps = { requestSanitize: sanitize, blockedUntilOverride: blocked, finalScan: () => false, ...overrides };
  return { deps, sanitize, blocked };
}

describe("readBody — 'no body' versus 'a body we cannot read' (F-02)", () => {
  it("treats null, undefined, an empty string and an empty buffer as absent (nothing to protect)", async () => {
    for (const raw of [null, undefined, "", new ArrayBuffer(0)]) {
      expect((await readBody(raw)).status).toBe("absent");
    }
  });

  it.each([
    ["URLSearchParams", () => new URLSearchParams({ "f.req": "x" })],
    ["FormData", () => { const f = new FormData(); f.append("a", "b"); return f; }],
    ["a ReadableStream", () => new ReadableStream()],
    ["binary that is not text", () => new Uint8Array([0xff, 0xfe, 0x00, 0x01])],
    ["a plain object", () => ({ some: "object" })]
  ])("reports %s as unreadable, NOT as absent", async (_label, make) => {
    expect((await readBody(make())).status).toBe("unreadable");
  });

  it("reads plain UTF-8 bytes and a plain Blob as text instead of waving them through", async () => {
    const fromBytes = await readBody(new TextEncoder().encode('{"prompt":"hi"}'));
    expect(fromBytes).toMatchObject({ status: "readable", body: { text: '{"prompt":"hi"}', kind: "bytes", wasGzipped: false } });

    const fromBlob = await readBody(new Blob(['{"prompt":"hi"}'], { type: "application/json" }));
    expect(fromBlob).toMatchObject({ status: "readable", body: { kind: "blob", blobType: "application/json" } });
  });
});

describe("encodeBody — rewritten text goes back in the form the page supplied", () => {
  it("a string stays a string", async () => {
    expect(await encodeBody({ text: "x", wasGzipped: false, kind: "string" }, "y")).toBe("y");
  });

  it("bytes come back as bytes, a Blob as a Blob with its original type, gzip as gzip", async () => {
    const asBytes = await encodeBody({ text: "x", wasGzipped: false, kind: "bytes" }, "hello");
    expect(asBytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(asBytes as Uint8Array)).toBe("hello");

    const asBlob = (await encodeBody({ text: "x", wasGzipped: false, kind: "blob", blobType: "application/json" }, "hello")) as Blob;
    expect(asBlob.type).toBe("application/json");
    expect(await asBlob.text()).toBe("hello");

    const gz = (await encodeBody({ text: "x", wasGzipped: true, kind: "bytes" }, "hello")) as Uint8Array;
    expect(gz[0]).toBe(0x1f);
    expect(gz[1]).toBe(0x8b);
  });
});

describe("protectBody — malformed sanitizer answers and oversized input (B-03)", () => {
  const body = { text: geminiBody("My PAN is ABCDE1234F."), wasGzipped: false };

  it.each([
    ["too few strings", async () => [] as string[]],
    ["too many strings", async () => ["a", "b"]],
    ["a non-string entry", async () => [42 as unknown as string]],
    ["something that is not an array", async () => "text" as unknown as string[]]
  ])("blocks, and never sends raw, when the answer has %s", async (_label, answer) => {
    const { deps, blocked } = makeDeps({ requestSanitize: answer });
    expect(await protectBody(geminiAdapter, GEMINI_PATH, body, deps)).toBeNull();
    expect(blocked).toHaveBeenCalledWith("sanitize-failed");
  });

  it("blocks a message larger than CipherLayer will scan, without calling the sanitizer", async () => {
    const huge = { text: geminiBody("x".repeat(1_000_001)), wasGzipped: false };
    const { deps, blocked, sanitize } = makeDeps();
    expect(await protectBody(geminiAdapter, GEMINI_PATH, huge, deps)).toBeNull();
    expect(blocked).toHaveBeenCalledWith("input-too-large");
    expect(sanitize).not.toHaveBeenCalled();
  });

  it("preserves the body's original form (kind, blob type) when it rewrites", async () => {
    const { deps } = makeDeps();
    const result = await protectBody(geminiAdapter, GEMINI_PATH, { text: geminiBody("My PAN is ABCDE1234F."), wasGzipped: false, kind: "blob", blobType: "text/plain" }, deps);
    expect(result).toMatchObject({ kind: "blob", blobType: "text/plain" });
    expect(result!.text).not.toContain("ABCDE1234F");
  });
});
