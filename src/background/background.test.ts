import { describe, expect, it } from "vitest";
import { addDetections, localDateKey, statsForToday, totalProtected } from "./stats";
import { isTrustedSender, MAX_VALUE_CHARS, validateMessage } from "./validate";

const EXT_ID = "abcdefghijklmnopabcdefghijklmnop";
const supported = (host: string) => ["gemini.google.com", "chatgpt.com", "claude.ai"].includes(host);

describe("F-13 — isTrustedSender", () => {
  const good = { id: EXT_ID, tab: { url: "https://gemini.google.com/app" }, url: "https://gemini.google.com/app", origin: "https://gemini.google.com" };

  it("accepts this extension's content script on a supported site", () => {
    expect(isTrustedSender(good, EXT_ID, supported)).toBe(true);
  });

  it("accepts a frame the page created (about:blank) via the top-level tab's site", () => {
    expect(isTrustedSender({ id: EXT_ID, tab: { url: "https://claude.ai/new" }, url: "about:blank", origin: "null" }, EXT_ID, supported)).toBe(true);
  });

  it.each([
    ["another extension", { ...good, id: "someone-elses-extension-id" }],
    ["no id at all", { ...good, id: undefined }],
    ["no tab (a popup or the worker itself)", { id: EXT_ID, url: "chrome-extension://x/popup.html" }],
    ["a tab on an unsupported site", { id: EXT_ID, tab: { url: "https://evil.example/" }, url: "https://evil.example/", origin: "https://evil.example" }],
    ["a lookalike host", { id: EXT_ID, tab: { url: "https://gemini.google.com.evil.example/" }, url: "https://gemini.google.com.evil.example/" }]
  ])("rejects %s", (_label, sender) => {
    expect(isTrustedSender(sender, EXT_ID, supported)).toBe(false);
  });
});

describe("F-13 — validateMessage", () => {
  it("accepts a token request and returns only the known fields", () => {
    expect(
      validateMessage({ type: "cipherlayer/vault-get-or-create-token", dataType: "PAN", normalizedValue: "ABCDE1234F", originalValue: "abcde1234f", junk: 1 })
    ).toEqual({ kind: "token", dataType: "PAN", normalizedValue: "ABCDE1234F", originalValue: "abcde1234f" });
  });

  it("accepts a reverse lookup with a hex suffix of 8 to 64 characters", () => {
    expect(validateMessage({ type: "cipherlayer/vault-reverse-lookup", dataType: "EMAIL", suffix: "deadbeef" })).toMatchObject({ kind: "reverse" });
    expect(validateMessage({ type: "cipherlayer/vault-reverse-lookup", dataType: "EMAIL", suffix: "a".repeat(64) })).toMatchObject({ kind: "reverse" });
  });

  it("accepts a detections message with counts per known type", () => {
    expect(validateMessage({ type: "cipherlayer/detections", counts: { PAN: 3, EMAIL: 1 } })).toEqual({ kind: "detections", counts: { PAN: 3, EMAIL: 1 } });
  });

  it.each([
    ["null", null],
    ["a string", "cipherlayer/detections"],
    ["an unknown type", { type: "cipherlayer/anything-else" }],
    ["the old per-value detection message", { type: "cipherlayer/detection", dataType: "PAN" }],
    ["an unknown data type", { type: "cipherlayer/vault-get-or-create-token", dataType: "DRIVING_LICENSE", normalizedValue: "x", originalValue: "x" }],
    ["an empty value", { type: "cipherlayer/vault-get-or-create-token", dataType: "PAN", normalizedValue: "", originalValue: "x" }],
    ["a non-string value", { type: "cipherlayer/vault-get-or-create-token", dataType: "PAN", normalizedValue: 5, originalValue: "x" }],
    ["an oversized value", { type: "cipherlayer/vault-get-or-create-token", dataType: "PAN", normalizedValue: "a".repeat(MAX_VALUE_CHARS + 1), originalValue: "x" }],
    ["a short suffix", { type: "cipherlayer/vault-reverse-lookup", dataType: "PAN", suffix: "abc" }],
    ["a non-hex suffix", { type: "cipherlayer/vault-reverse-lookup", dataType: "PAN", suffix: "zzzzzzzz" }],
    ["counts with an unknown type", { type: "cipherlayer/detections", counts: { DRIVING_LICENSE: 1 } }],
    ["a fractional count", { type: "cipherlayer/detections", counts: { PAN: 1.5 } }],
    ["a huge count", { type: "cipherlayer/detections", counts: { PAN: 1_000_000 } }],
    ["empty counts", { type: "cipherlayer/detections", counts: {} }]
  ])("rejects %s", (_label, message) => {
    expect(validateMessage(message)).toBeNull();
  });
});

describe("B-01 — the daily counter really is daily", () => {
  const day1 = new Date(2026, 8, 24, 10, 0, 0);
  const day1Evening = new Date(2026, 8, 24, 23, 59, 0);
  const day2 = new Date(2026, 8, 25, 0, 1, 0);

  it("formats the LOCAL date, not UTC", () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });

  it("accumulates within a day", () => {
    let stats = addDetections(undefined, { PAN: 2 }, day1);
    stats = addDetections(stats, { PAN: 1, EMAIL: 1 }, day1Evening);
    expect(stats.counts).toEqual({ PAN: 3, EMAIL: 1 });
    expect(totalProtected(stats)).toBe(4);
  });

  it("starts over the next day instead of carrying yesterday's total", () => {
    const yesterday = addDetections(undefined, { PAN: 5 }, day1);
    expect(totalProtected(statsForToday(yesterday, day2))).toBe(0);
    expect(addDetections(yesterday, { PAN: 1 }, day2).counts).toEqual({ PAN: 1 });
  });

  it("treats the old bare-counts format and garbage as an empty day", () => {
    expect(totalProtected(statsForToday({ PAN: 40, EMAIL: 2 }, day1))).toBe(0);
    expect(totalProtected(statsForToday("garbage", day1))).toBe(0);
    expect(totalProtected(statsForToday(null, day1))).toBe(0);
    expect(totalProtected(statsForToday({ date: "2026-09-24", counts: "nope" }, day1))).toBe(0);
  });
});
