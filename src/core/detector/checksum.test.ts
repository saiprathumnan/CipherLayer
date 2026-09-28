import { describe, expect, it } from "vitest";
import { generateVerhoeffCheckDigit, verhoeffIsValid } from "./checksum";

describe("verhoeff checksum", () => {
  it("validates a number generated with its own check digit", () => {
    const payload = "234567890123456"; // arbitrary digit string
    const checkDigit = generateVerhoeffCheckDigit(payload);
    expect(verhoeffIsValid(payload + String(checkDigit))).toBe(true);
  });

  it("rejects a single corrupted digit", () => {
    const payload = "234567890123456";
    const checkDigit = generateVerhoeffCheckDigit(payload);
    const valid = payload + String(checkDigit);
    const corrupted = "9" + valid.slice(1); // change the first digit
    expect(verhoeffIsValid(corrupted)).toBe(false);
  });

  it("rejects non-digit input", () => {
    expect(verhoeffIsValid("12ab")).toBe(false);
  });
});
