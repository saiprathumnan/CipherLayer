import { describe, expect, it } from "vitest";
import { detect } from "./index";
import { luhnIsValid } from "./checksum";
import { normalizeWithMap, toOriginalSpan } from "./normalize";
import { normalizeValue } from "../tokenizer/normalizeValue";

// Regression tests for the findings in docs/security/pentest-report.md
// (F-03 quadratic time, F-04 evasion, F-05 credit cards). Each group names the
// finding it locks down.

const ZWSP = "​";
const ZWJ = "‍";
const SHY = "­";
const RLM = "‏";

describe("F-04 — invisible characters and separators no longer hide an identifier", () => {
  it.each([
    ["zero-width space", `ABCDE${ZWSP}1234F`],
    ["zero-width joiner", `ABC${ZWJ}DE1234F`],
    ["soft hyphen", `ABCDE${SHY}1234F`],
    ["right-to-left mark", `ABCDE${RLM}1234F`],
    ["combining accent on a letter", "ABCDÉ1234F"],
    ["precomposed accented letter", "ABCDÉ1234F"],
    ["underscore separators", "ABCDE_1234_F"],
    ["dot separators", "ABCDE.1234.F"],
    ["slash separators", "ABCDE/1234/F"],
    ["two spaces between groups", "ABCDE  1234  F"]
  ])("PAN with %s is detected and the WHOLE written value is covered", (_label, value) => {
    const text = `My PAN is ${value}.`;
    const found = detect(text).find((d) => d.type === "PAN");
    expect(found, `PAN not found in ${JSON.stringify(text)}`).toBeDefined();
    expect(found!.value).toBe(value);
    expect(text.slice(found!.start, found!.end)).toBe(value);
  });

  it.each([
    ["Aadhaar", `Aadhaar: 1234${ZWSP}5678${ZWSP}9012.`, "AADHAAR"],
    ["phone", `Phone: 98765${ZWSP}43210.`, "PHONE"],
    ["email", `Email: rahul${ZWSP}.verma@example.com.`, "EMAIL"],
    ["bank account", `account no 50100${ZWSP}123456789.`, "BANK_ACCOUNT"]
  ])("%s with a zero-width space inside is detected as one whole value", (_label, text, type) => {
    const found = detect(text).find((d) => d.type === type);
    expect(found, `${type} not found in ${JSON.stringify(text)}`).toBeDefined();
    // The zero-width space is INSIDE the reported span, so replacing the span leaves no fragment behind.
    expect(found!.value).toContain(ZWSP);
    expect(text.slice(0, found!.start) + "<X>" + text.slice(found!.end)).not.toMatch(/\d{4}|rahul/);
  });

  it("the same identifier with and without invisible characters gets the same token input", () => {
    expect(normalizeValue("PAN", `ABCDE${ZWSP}1234F`)).toBe(normalizeValue("PAN", "ABCDE1234F"));
    expect(normalizeValue("AADHAAR", `1234${ZWSP}5678 9012`)).toBe(normalizeValue("AADHAAR", "1234 5678 9012"));
    expect(normalizeValue("EMAIL", `Rahul${ZWSP}@Example.com`)).toBe(normalizeValue("EMAIL", "rahul@example.com"));
  });

  it.each([
    ["bracketed +91", "(+91) 98765 43210"],
    ["dot separator", "98765.43210"],
    ["every digit spaced", "9 8 7 6 5 4 3 2 1 0"],
    ["international number", "+1 415 555 0132"]
  ])("phone written as %s is covered in full", (_label, value) => {
    const text = `Phone: ${value}.`;
    const found = detect(text).find((d) => d.type === "PHONE");
    expect(found?.value).toBe(value);
  });

  it("a list of ungrouped 12-digit numbers separated by single spaces is detected in full (regression)", () => {
    const text = "aadhaar 123456789012 234567890123 345678901234";
    const values = detect(text).map((d) => d.value);
    expect(values).toEqual(["123456789012", "234567890123", "345678901234"]);
  });

  it("keeps offsets correct when 'İ' would change a lowercased string's length", () => {
    const text = "İİİ PAN ABCDE1234F";
    const found = detect(text).find((d) => d.type === "PAN");
    expect(found?.value).toBe("ABCDE1234F");
  });
});

describe("F-05 — credit cards, JWTs and private keys", () => {
  it.each([
    ["Luhn-valid, ungrouped", "4111111111111111"],
    ["Luhn-valid, grouped 4-4-4-4", "4111 1111 1111 1111"],
    ["Luhn-valid, hyphenated", "4111-1111-1111-1111"],
    ["Amex 4-6-5", "3782 822463 10005"]
  ])("detects a card number: %s", (_label, number) => {
    const text = `Card: ${number}.`;
    const found = detect(text).find((d) => d.type === "CREDIT_CARD");
    expect(found?.value).toBe(number);
    // The old behavior: reported as Aadhaar with 4 digits left in the clear.
    expect(detect(text).some((d) => d.type === "AADHAAR")).toBe(false);
  });

  it("detects a grouped 4-4-4-4 number that fails Luhn (grouping is card-shaped)", () => {
    const found = detect("Number 1234 5678 9012 3456 ok").find((d) => d.type === "CREDIT_CARD");
    expect(found?.value).toBe("1234 5678 9012 3456");
  });

  it("detects a non-Luhn number when a card keyword is nearby", () => {
    expect(detect("my credit card is 1234567890123456").some((d) => d.type === "CREDIT_CARD")).toBe(true);
  });

  it("does NOT flag a bare, ungrouped, non-Luhn 16-digit run with no card context (order ids, timestamps)", () => {
    expect(detect("Order 1234567890123456 shipped").some((d) => d.type === "CREDIT_CARD")).toBe(false);
  });

  it("still calls a grouped number next to an account keyword a bank account", () => {
    expect(detect("ACCOUNT NUMBER 1234 5678 9012 3456").find((d) => d.value === "1234 5678 9012 3456")?.type).toBe("BANK_ACCOUNT");
  });

  it("detects a JWT as an API key", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
    expect(detect(`token: ${jwt}`).find((d) => d.type === "API_KEY")?.value).toBe(jwt);
  });

  it("detects a whole PEM private key block", () => {
    const pem = "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAxyz\nabc123\n-----END RSA PRIVATE KEY-----";
    expect(detect(`here you go:\n${pem}\nthanks`).find((d) => d.type === "API_KEY")?.value).toBe(pem);
  });

  it("detects a PEM header on its own (truncated paste)", () => {
    expect(detect("-----BEGIN PRIVATE KEY-----").some((d) => d.type === "API_KEY")).toBe(true);
  });
});

describe("luhnIsValid", () => {
  it("accepts well-known test card numbers and rejects a one-digit change", () => {
    expect(luhnIsValid("4111111111111111")).toBe(true);
    expect(luhnIsValid("378282246310005")).toBe(true);
    expect(luhnIsValid("4111111111111112")).toBe(false);
    expect(luhnIsValid("not digits")).toBe(false);
  });
});

describe("normalizeWithMap", () => {
  it("drops invisible characters and maps every kept character back to its original span", () => {
    const input = `A${ZWSP}B${SHY}C`;
    const n = normalizeWithMap(input);
    expect(n.text).toBe("ABC");
    // 'A'..'C' in the normalized text spans the whole original string, invisibles included.
    expect(toOriginalSpan(n, 0, 3)).toEqual({ start: 0, end: input.length });
  });

  it("maps a folded lookalike back to the single original character", () => {
    const n = normalizeWithMap("xЕy"); // Cyrillic Е
    expect(n.text).toBe("xEy");
    expect(toOriginalSpan(n, 1, 2)).toEqual({ start: 1, end: 2 });
  });

  it("strips control characters but keeps ordinary whitespace", () => {
    expect(normalizeWithMap("a\u0000b\tc\nd").text).toBe("ab\tc\nd");
  });
});

describe("F-03 — detection time stays roughly linear on adversarial input", () => {
  // Generous bounds (10-30x the measured time) so this only fails on a real
  // complexity regression, not on a slow machine.
  function timed(text: string): number {
    const t0 = performance.now();
    detect(text);
    return performance.now() - t0;
  }

  it("a 494,000-character spreadsheet-like paste (took 27.6 s before the fix)", () => {
    const csv = Array.from({ length: 8000 }, (_, i) => `User ${i},9${String(100000000 + i).slice(-9)},user${i}@example.com,acct ${50100000000000 + i}`).join("\n");
    expect(timed(csv)).toBeLessThan(4000);
  });

  it("64,000 characters of 'a.a.a.…' with no '@' (took 4.5 s before the fix)", () => {
    expect(timed("a.".repeat(32000))).toBeLessThan(2000);
  });

  it("16,000 phone-number candidates (took 1.3 s before the fix)", () => {
    expect(timed("9876543210 ".repeat(16000))).toBeLessThan(2000);
  });
});
