import { describe, expect, it } from "vitest";
import { detect } from "../detector";
import { sanitize } from "./index";
import { hmacTokenProvider, importHmacKey } from "../tokenizer/hmac";
import { finalScanFindsResidualSecret } from "../../content/finalScan";
import { STORY, STORY_MUST_SURVIVE, STORY_SECRETS } from "./story.fixture";

async function runStory() {
  const key = await importHmacKey(new Uint8Array(32).fill(7));
  return sanitize(STORY, detect(STORY), hmacTokenProvider(key));
}

describe("story mode — PAN + Aadhaar + bank accounts in one realistic prompt", () => {
  it("the fixture is self-consistent: every listed secret really appears in the story", () => {
    for (const { value } of STORY_SECRETS) {
      expect(STORY, `"${value}" missing from STORY`).toContain(value);
    }
  });

  it("protects every secret, with the right type", async () => {
    const { replacements } = await runStory();
    for (const { value, type } of STORY_SECRETS) {
      const hit = replacements.find((r) => r.originalValue === value);
      expect(hit, `"${value}" was not detected`).toBeDefined();
      expect(hit?.type, `"${value}" detected as the wrong type`).toBe(type);
    }
  });

  it("detects nothing beyond the listed secrets (no false positives in the story)", async () => {
    const { replacements } = await runStory();
    const expected = new Set(STORY_SECRETS.map((s) => s.value));
    const unexpected = replacements.filter((r) => !expected.has(r.originalValue)).map((r) => `${r.type}:${r.originalValue}`);
    expect(unexpected).toEqual([]);
    expect(replacements).toHaveLength(STORY_SECRETS.length);
  });

  it("no raw value survives in the sanitized text — in any formatting", async () => {
    const { sanitizedText } = await runStory();
    for (const { value } of STORY_SECRETS) {
      expect(sanitizedText).not.toContain(value);
    }
    // Also the compact digit form of each numeric identifier, so a
    // half-redacted "1234 <TOKEN>" style leak would be caught too.
    for (const compact of ["123456789012", "234567890123", "987654321012", "50100123456789", "30123456789", "0012345678901234"]) {
      expect(sanitizedText.replace(/[\s-]/g, "")).not.toContain(compact);
    }
    expect(sanitizedText.toLowerCase()).not.toContain("abcde1234f");
    expect(sanitizedText).not.toContain("१२३४");
  });

  it("leaves everything that isn't sensitive exactly as written (§24 prompt integrity)", async () => {
    const { sanitizedText } = await runStory();
    for (const phrase of STORY_MUST_SURVIVE) {
      expect(sanitizedText, `"${phrase}" was altered`).toContain(phrase);
    }
  });

  it("the same identifier gets the same token however it was written (§19)", async () => {
    const { replacements } = await runStory();
    const tokenOf = (value: string) => replacements.find((r) => r.originalValue === value)?.token;

    expect(tokenOf("1234 5678 9012")).toBe(tokenOf("1234-5678-9012"));
    expect(tokenOf("abcde1234f")).toBe(tokenOf("ABCDE1234F"));
    // ...and genuinely different identifiers do not collide.
    expect(tokenOf("1234 5678 9012")).not.toBe(tokenOf("2345 6789 0123"));
    expect(tokenOf("ABCDE1234F")).not.toBe(tokenOf("PQRSX 9876 K"));
    expect(tokenOf("50100123456789")).not.toBe(tokenOf("30123456789"));
  });

  it("the Devanagari-digit Aadhaar maps to the same token as its ASCII twin", async () => {
    const { replacements } = await runStory();
    const tokenOf = (value: string) => replacements.find((r) => r.originalValue === value)?.token;
    expect(tokenOf("१२३४ ५६७८ ९०१२")).toBe(tokenOf("1234 5678 9012"));
  });

  it("emits the expected token families", async () => {
    const { sanitizedText } = await runStory();
    const count = (re: RegExp) => (sanitizedText.match(re) ?? []).length;
    expect(count(/<PAN_[0-9a-f]{8}>/g)).toBe(3);
    expect(count(/<AADHAAR_[0-9a-f]{8}>/g)).toBe(5);
    expect(count(/<BANK_ACCOUNT_[0-9a-f]{8}>/g)).toBe(3);
    expect(count(/<PHONE_[0-9a-f]{8}>/g)).toBe(1);
    expect(count(/<EMAIL_[0-9a-f]{8}>/g)).toBe(1);
    expect(count(/<PERSON_NAME_[0-9a-f]{8}>/g)).toBe(1);
  });

  it("passes the final outbound scan (§31) — nothing high-confidence is left to leak", async () => {
    const { sanitizedText } = await runStory();
    expect(finalScanFindsResidualSecret([sanitizedText])).toBe(false);
  });
});
