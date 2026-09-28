import { describe, expect, it } from "vitest";
import { finalScanFindsResidualSecret } from "./finalScan";

describe("finalScanFindsResidualSecret", () => {
  it("returns false for properly sanitized text (tokens only)", () => {
    const texts = ["My PAN is <PAN_a83f2c>.", "Email: <EMAIL_1a2b3c>, phone <PHONE_9f8e7d>."];
    expect(finalScanFindsResidualSecret(texts)).toBe(false);
  });

  it("returns false for ordinary prose with nothing sensitive", () => {
    expect(finalScanFindsResidualSecret(["Just a normal message, nothing to see here."])).toBe(false);
  });

  it("returns true if a raw PAN somehow survived sanitization", () => {
    const texts = ["My PAN is ABCDE1234F, unfortunately not replaced."];
    expect(finalScanFindsResidualSecret(texts)).toBe(true);
  });

  it("checks every string in the array, not just the first", () => {
    const texts = ["This one is clean.", "But this one has ABCDE1234F in it."];
    expect(finalScanFindsResidualSecret(texts)).toBe(true);
  });

  it("does not false-positive on the token format itself", () => {
    // Tokens contain <, _, and hex — none of the detector patterns should
    // match this shape (PAN/Aadhaar/phone need bare digit/letter runs,
    // email needs an @, API_KEY's entropy fallback needs no surrounding
    // "<TYPE_" context keywords to match on).
    const texts = ["<AADHAAR_8f31a2> <API_KEY_c9d2e1> <PHONE_001122>"];
    expect(finalScanFindsResidualSecret(texts)).toBe(false);
  });
});
