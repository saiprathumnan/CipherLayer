import { describe, expect, it } from "vitest";
import { LIMITS, parseIsolatedToMain, parseMainToIsolated } from "./protocol";

describe("parseMainToIsolated", () => {
  it("accepts a well-formed sanitize request and returns only the known fields", () => {
    const parsed = parseMainToIsolated({ kind: "sanitize-request", id: "abc-1", texts: ["a", "b"], extra: "ignored" });
    expect(parsed).toEqual({ kind: "sanitize-request", id: "abc-1", texts: ["a", "b"] });
  });

  it("accepts a blocked notice with a known reason", () => {
    expect(parseMainToIsolated({ kind: "blocked", id: "x1", reason: "unreadable-body" })).toEqual({
      kind: "blocked",
      id: "x1",
      reason: "unreadable-body"
    });
  });

  it.each([
    ["null", null],
    ["a string", "sanitize-request"],
    ["an array", []],
    ["a kind that only flows the other way", { kind: "user-override", id: "x1" }],
    ["a missing id", { kind: "sanitize-request", texts: [] }],
    ["an id with a space", { kind: "sanitize-request", id: "a b", texts: [] }],
    ["an id that is too long", { kind: "sanitize-request", id: "a".repeat(65), texts: [] }],
    ["texts that is not an array", { kind: "sanitize-request", id: "x", texts: "hello" }],
    ["a non-string text", { kind: "sanitize-request", id: "x", texts: ["ok", 5] }],
    ["an unknown blocked reason", { kind: "blocked", id: "x", reason: "because" }]
  ])("rejects %s", (_label, input) => {
    expect(parseMainToIsolated(input)).toBeNull();
  });

  it("rejects too many strings and too many characters, but accepts exactly the limit", () => {
    expect(parseMainToIsolated({ kind: "sanitize-request", id: "x", texts: Array(LIMITS.MAX_TEXTS + 1).fill("a") })).toBeNull();
    expect(parseMainToIsolated({ kind: "sanitize-request", id: "x", texts: ["a".repeat(LIMITS.MAX_TOTAL_CHARS + 1)] })).toBeNull();
    expect(parseMainToIsolated({ kind: "sanitize-request", id: "x", texts: ["a".repeat(LIMITS.MAX_TOTAL_CHARS)] })).not.toBeNull();
  });
});

describe("parseIsolatedToMain", () => {
  it("accepts a response, an error and an override", () => {
    expect(parseIsolatedToMain({ kind: "sanitize-response", id: "x", sanitizedTexts: ["<PAN_1>"], protectedCount: 1 })).toEqual({
      kind: "sanitize-response",
      id: "x",
      sanitizedTexts: ["<PAN_1>"],
      protectedCount: 1
    });
    expect(parseIsolatedToMain({ kind: "sanitize-error", id: "x", message: "boom" })).toEqual({ kind: "sanitize-error", id: "x", message: "boom" });
    expect(parseIsolatedToMain({ kind: "user-override", id: "x" })).toEqual({ kind: "user-override", id: "x" });
  });

  it("truncates an over-long error message instead of passing it on", () => {
    const parsed = parseIsolatedToMain({ kind: "sanitize-error", id: "x", message: "m".repeat(5000) });
    expect(parsed && parsed.kind === "sanitize-error" ? parsed.message.length : -1).toBe(LIMITS.MAX_ERROR_MESSAGE_CHARS);
  });

  it.each([
    ["a negative count", { kind: "sanitize-response", id: "x", sanitizedTexts: [], protectedCount: -1 }],
    ["a fractional count", { kind: "sanitize-response", id: "x", sanitizedTexts: [], protectedCount: 1.5 }],
    ["a non-string entry", { kind: "sanitize-response", id: "x", sanitizedTexts: [1], protectedCount: 0 }],
    ["a request sent the wrong way", { kind: "sanitize-request", id: "x", texts: [] }],
    ["an unknown kind", { kind: "whatever", id: "x" }]
  ])("rejects %s", (_label, input) => {
    expect(parseIsolatedToMain(input)).toBeNull();
  });
});
