import { describe, expect, it } from "vitest";
import { geminiAdapter } from "./gemini";
import { writeBackTexts, type DecodedBody } from "./types";

const PATH = "/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate";
// This codec always returns a DecodedBody (never null) — unrecognized bodies come back with value: undefined.
const codec = { decode: (text: string): DecodedBody => geminiAdapter.codec!.decode(text)! };

// A real StreamGenerate body captured from a logged-out gemini.google.com
// send (first message of a new chat). Only the ~1.6 KB opaque session token
// was shortened; everything else, including the trailing "&", is verbatim.
const CAPTURED_BODY =
  "f.req=%5Bnull%2C%22%5B%5B%5C%22CLPROBE_MARKER_8812%20say%20hi%20in%20three%20words%5C%22%2C0%2Cnull%2Cnull%2Cnull%2Cnull%2C0%5D%2C%5B%5C%22en-US%5C%22%5D%2C%5B%5C%22%5C%22%2C%5C%22%5C%22%2C%5C%22%5C%22%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C%5C%22%5C%22%5D%2C%5C%22!SHORTENED_OPAQUE_TOKEN%5C%22%2C%5C%2251b8c1c87d8caa333da9a2454e22a244%5C%22%2Cnull%2C%5B1%5D%2C1%2Cnull%2Cnull%2C1%2C0%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C%5B%5B0%5D%5D%2C0%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C1%2Cnull%2Cnull%2C%5B4%5D%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C%5B2%5D%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C0%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C%5C%22EE73CB3E-F021-4CA7-854D-D4819F8CBFE4%5C%22%2Cnull%2C%5B%5D%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C2%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C6%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2Cnull%2C0%2Cnull%2Cnull%2Cnull%2Cnull%2C0%2Cnull%2C1%5D%22%5D&";

/** Encodes a prompt + arbitrary trailing fields the same way the page does. */
function buildBody(prompt: string, extra: string[] = []): string {
  const inner = [[prompt, 0, null, null, null, null, 0], ["en-US"], ["", "", ""], "tok", 7.5, ...extra];
  return "f.req=" + encodeURIComponent(JSON.stringify([null, JSON.stringify(inner)])) + "&";
}

describe("geminiAdapter.matchesRequest", () => {
  it("matches the StreamGenerate endpoint", () => {
    expect(geminiAdapter.matchesRequest(PATH, "POST")).toBe(true);
  });

  it("matches the multi-account /u/N/ prefix", () => {
    expect(geminiAdapter.matchesRequest(`/u/1${PATH}`, "POST")).toBe(true);
  });

  it("does not match batchexecute (unrelated RPCs: history, settings, ...)", () => {
    expect(geminiAdapter.matchesRequest("/_/BardChatUi/data/batchexecute", "POST")).toBe(false);
  });

  it("does not match a longer path that merely starts the same way", () => {
    expect(geminiAdapter.matchesRequest(`${PATH}/extra`, "POST")).toBe(false);
  });

  it("does not match non-POST requests", () => {
    expect(geminiAdapter.matchesRequest(PATH, "GET")).toBe(false);
  });
});

describe("gemini codec — the real captured body", () => {
  it("decodes to the inner array, with the prompt at [0][0]", () => {
    const decoded = codec.decode(CAPTURED_BODY);
    expect(Array.isArray(decoded.value)).toBe(true);
    expect((decoded.value as unknown[][])[0]?.[0]).toBe("CLPROBE_MARKER_8812 say hi in three words");
  });

  it("round-trips byte-for-byte when nothing was changed", () => {
    expect(codec.decode(CAPTURED_BODY).serialize()).toBe(CAPTURED_BODY);
  });

  it("extracts exactly one text, at path [0, 0]", () => {
    const decoded = codec.decode(CAPTURED_BODY);
    expect(geminiAdapter.extractUserTexts(PATH, decoded.value)).toEqual([
      { path: [0, 0], text: "CLPROBE_MARKER_8812 say hi in three words" }
    ]);
  });
});

describe("gemini codec — rewriting", () => {
  it("writes a sanitized prompt back and leaves everything else in the body identical", () => {
    const decoded = codec.decode(CAPTURED_BODY);
    const extracted = geminiAdapter.extractUserTexts(PATH, decoded.value)!;
    writeBackTexts(decoded.value as Record<string, unknown>, extracted, ["My PAN is <PAN_a83f2c>."]);

    const rewritten = decoded.serialize();
    const after = codec.decode(rewritten);
    const before = codec.decode(CAPTURED_BODY);

    const beforeArr = before.value as unknown[];
    const afterArr = after.value as unknown[];
    expect((afterArr[0] as unknown[])[0]).toBe("My PAN is <PAN_a83f2c>.");
    // Every other top-level field, and the rest of the message array, is untouched.
    expect(afterArr.slice(1)).toEqual(beforeArr.slice(1));
    expect((afterArr[0] as unknown[]).slice(1)).toEqual((beforeArr[0] as unknown[]).slice(1));
    // And the on-the-wire framing survives: the trailing "&" is still there.
    expect(rewritten.endsWith("&")).toBe(true);
  });

  it("survives quotes, backslashes, newlines and non-ASCII in the prompt", () => {
    const prompt = 'He said "hi" \\ path\\to\nnew line — नमस्ते 😀 <tag> a+b&c=d';
    const decoded = codec.decode(buildBody("placeholder"));
    writeBackTexts(decoded.value as Record<string, unknown>, [{ path: [0, 0], text: "placeholder" }], [prompt]);

    const roundTripped = codec.decode(decoded.serialize());
    expect(((roundTripped.value as unknown[][])[0] as unknown[])[0]).toBe(prompt);
  });

  it("leaves other &-separated form fields (e.g. the signed-in `at=` token) verbatim", () => {
    const body = buildBody("hello") + "at=AJtoken%2Bwith%3Dchars%3A123";
    const decoded = codec.decode(body);
    expect(decoded.value).toBeDefined();
    writeBackTexts(decoded.value as Record<string, unknown>, [{ path: [0, 0], text: "hello" }], ["HELLO"]);
    expect(decoded.serialize().endsWith("&at=AJtoken%2Bwith%3Dchars%3A123")).toBe(true);
  });
});

describe("gemini codec — fails closed on anything it can't safely rewrite", () => {
  it("reports an unrecognized body when there is no f.req field", () => {
    expect(codec.decode("at=abc&").value).toBeUndefined();
  });

  it("reports an unrecognized body for a malformed f.req", () => {
    expect(codec.decode("f.req=%E0%A4%A&").value).toBeUndefined();
    expect(codec.decode("f.req=not-json&").value).toBeUndefined();
  });

  it("reports an unrecognized body when the outer array isn't [null, <string>]", () => {
    expect(codec.decode("f.req=" + encodeURIComponent(JSON.stringify([null, { a: 1 }])) + "&").value).toBeUndefined();
  });

  it("refuses a body that would not survive a lossless round-trip (integer beyond 2^53)", () => {
    const inner = '[["prompt",0],["en-US"],[],12345678901234567890]';
    const body = "f.req=" + encodeURIComponent(JSON.stringify([null, inner])) + "&";
    // JSON.parse would silently turn that integer into 12345678901234567000.
    expect(codec.decode(body).value).toBeUndefined();
  });

  it("refuses a body whose inner JSON isn't formatted the way JSON.stringify would", () => {
    const inner = '[ ["prompt", 0], ["en-US"] ]';
    const body = "f.req=" + encodeURIComponent(JSON.stringify([null, inner])) + "&";
    expect(codec.decode(body).value).toBeUndefined();
  });
});

describe("geminiAdapter.extractUserTexts", () => {
  it("returns [] (schema-drift signal) when the prompt isn't where it's expected", () => {
    expect(geminiAdapter.extractUserTexts(PATH, undefined)).toEqual([]);
    expect(geminiAdapter.extractUserTexts(PATH, {})).toEqual([]);
    expect(geminiAdapter.extractUserTexts(PATH, [])).toEqual([]);
    expect(geminiAdapter.extractUserTexts(PATH, ["not an array"])).toEqual([]);
    expect(geminiAdapter.extractUserTexts(PATH, [[42]])).toEqual([]);
    expect(geminiAdapter.extractUserTexts(PATH, [[""]])).toEqual([]);
  });

  it("returns null for a path matchesRequest wouldn't have accepted", () => {
    expect(geminiAdapter.extractUserTexts("/_/BardChatUi/data/batchexecute", [["x"]])).toBeNull();
  });
});
