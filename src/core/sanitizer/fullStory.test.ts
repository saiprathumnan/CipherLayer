import { describe, expect, it } from "vitest";
import { detect } from "../detector";
import { sanitize } from "./index";
import { hmacTokenProvider, importHmacKey } from "../tokenizer/hmac";
import { normalizeValue } from "../tokenizer/normalizeValue";
import { finalScanFindsResidualSecret } from "../../content/finalScan";
import { FULL_STORY, FULL_STORY_MUST_SURVIVE, FULL_STORY_SECRETS } from "./story.fixture";

// "Full story" — every data type in one message. Runs the same pipeline the
// extension runs: detect -> sanitize (HMAC tokens) -> final scan.

async function run() {
  const key = await importHmacKey(new Uint8Array(32).fill(7));
  return sanitize(FULL_STORY, detect(FULL_STORY), hmacTokenProvider(key));
}

describe("full story — all fourteen data types in one realistic message", () => {
  it("the fixture is self-consistent: every listed value appears in the story exactly as written", () => {
    for (const { value } of FULL_STORY_SECRETS) {
      expect(FULL_STORY, `"${value}" missing from FULL_STORY`).toContain(value);
    }
  });

  it("covers every data type the detector supports", () => {
    const covered = new Set(FULL_STORY_SECRETS.map((s) => s.type));
    expect([...covered].sort()).toEqual(
      ["AADHAAR", "ADDRESS", "API_KEY", "BANK_ACCOUNT", "CREDIT_CARD", "EMAIL", "IP_ADDRESS", "PAN", "PASSPORT", "PASSWORD", "PERSON_NAME", "PHONE", "SSN", "UPI_ID"]
    );
  });

  it("protects every value, with the right type", async () => {
    const { replacements } = await run();
    for (const { value, type } of FULL_STORY_SECRETS) {
      const hit = replacements.find((r) => r.originalValue === value);
      expect(hit, `"${value}" was not detected`).toBeDefined();
      expect(hit?.type, `"${value}" detected as ${hit?.type}, expected ${type}`).toBe(type);
    }
  });

  it("detects nothing beyond the listed values (no false positives in the story)", async () => {
    const { replacements } = await run();
    const expected = new Set(FULL_STORY_SECRETS.map((s) => s.value));
    const unexpected = replacements.filter((r) => !expected.has(r.originalValue)).map((r) => `${r.type}:${r.originalValue}`);
    expect(unexpected).toEqual([]);
    expect(replacements).toHaveLength(FULL_STORY_SECRETS.length);
  });

  it("no raw value survives anywhere in the sanitized text", async () => {
    const { sanitizedText } = await run();
    for (const { value } of FULL_STORY_SECRETS) {
      expect(sanitizedText, `"${value}" survived`).not.toContain(value);
    }
    // Pieces of the compound values, so a half-redacted address or key would be caught too.
    for (const piece of ["Green Residency", "Park Avenue", "Noida", "110001", "Tr0ub4dor", "Ab12Cd34", "SflKxwRJ", "okicici", "example.org", "0db8:85a3", "601234567890"]) {
      expect(sanitizedText, `fragment "${piece}" survived`).not.toContain(piece);
    }
  });

  it("leaves everything that isn't sensitive exactly as written", async () => {
    const { sanitizedText } = await run();
    for (const phrase of FULL_STORY_MUST_SURVIVE) {
      expect(sanitizedText, `"${phrase}" was altered`).toContain(phrase);
    }
  });

  it("emits a token for every type, with the expected counts", async () => {
    const { sanitizedText } = await run();
    const count = (type: string) => (sanitizedText.match(new RegExp(`<${type}_[0-9a-f]{8}>`, "g")) ?? []).length;
    expect({
      PERSON_NAME: count("PERSON_NAME"),
      PAN: count("PAN"),
      AADHAAR: count("AADHAAR"),
      EMAIL: count("EMAIL"),
      PHONE: count("PHONE"),
      BANK_ACCOUNT: count("BANK_ACCOUNT"),
      CREDIT_CARD: count("CREDIT_CARD"),
      PASSWORD: count("PASSWORD"),
      UPI_ID: count("UPI_ID"),
      SSN: count("SSN"),
      PASSPORT: count("PASSPORT"),
      ADDRESS: count("ADDRESS"),
      IP_ADDRESS: count("IP_ADDRESS"),
      API_KEY: count("API_KEY")
    }).toEqual({
      PERSON_NAME: 3,
      PAN: 2,
      AADHAAR: 2,
      EMAIL: 1,
      PHONE: 2,
      BANK_ACCOUNT: 1,
      CREDIT_CARD: 1,
      PASSWORD: 4,
      UPI_ID: 1,
      SSN: 1,
      PASSPORT: 1,
      ADDRESS: 2,
      IP_ADDRESS: 3,
      API_KEY: 3
    });
  });

  it("the same person written two ways ('Priya Nair' and 'priya nair') gets the same token", async () => {
    const { replacements } = await run();
    const tokenOf = (value: string) => replacements.find((r) => r.originalValue === value)?.token;
    expect(tokenOf("Priya Nair")).toBe(tokenOf("priya nair"));
    expect(tokenOf("Priya Nair")).not.toBe(tokenOf("Arjun Menon"));
    expect(normalizeValue("PERSON_NAME", "Priya Nair")).toBe(normalizeValue("PERSON_NAME", "priya nair"));
  });

  it("keeps the labels and sentence structure around the values", async () => {
    const { sanitizedText } = await run();
    expect(sanitizedText).toMatch(/my password is|portal password is <PASSWORD_[0-9a-f]{8}>/);
    expect(sanitizedText).toMatch(/cvv: <PASSWORD_[0-9a-f]{8}>/);
    expect(sanitizedText).toMatch(/I live at <ADDRESS_[0-9a-f]{8}>\./);
    expect(sanitizedText).toMatch(/UPI: <UPI_ID_[0-9a-f]{8}>\./);
  });

  it("re-running detection on the sanitized text finds nothing (our placeholders are never re-detected)", async () => {
    const { sanitizedText } = await run();
    expect(detect(sanitizedText)).toEqual([]);
    expect(finalScanFindsResidualSecret([sanitizedText])).toBe(false);
  });

  it("is idempotent: sanitizing the sanitized text changes nothing", async () => {
    const key = await importHmacKey(new Uint8Array(32).fill(7));
    const first = await sanitize(FULL_STORY, detect(FULL_STORY), hmacTokenProvider(key));
    const second = await sanitize(first.sanitizedText, detect(first.sanitizedText), hmacTokenProvider(key));
    expect(second.sanitizedText).toBe(first.sanitizedText);
    expect(second.replacements).toEqual([]);
  });
});
