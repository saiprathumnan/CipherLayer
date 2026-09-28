import { describe, expect, it } from "vitest";
import { buildMasker } from "./maskText";

const NBSP = " ";

describe("buildMasker", () => {
  it("masks a short value like a 3-digit CVV, but only when it stands alone", () => {
    const mask = buildMasker([{ original: "731", token: "<PASSWORD_1a2b3c4d>" }])!;
    expect(mask("cvv: 731, expiry 08/29")).toBe("cvv: <PASSWORD_1a2b3c4d>, expiry 08/29");
    expect(mask("cvv 731.")).toBe("cvv <PASSWORD_1a2b3c4d>.");
    expect(mask("order 17312 and A731B and 7310")).toBe("order 17312 and A731B and 7310");
  });

  it("does not rewrite a value found inside a longer letter or digit run", () => {
    const mask = buildMasker([{ original: "ABCDE1234F", token: "<PAN_1>" }])!;
    expect(mask("xABCDE1234Fy")).toBe("xABCDE1234Fy");
    expect(mask("PAN ABCDE1234F.")).toBe("PAN <PAN_1>.");
  });

  it("still masks values that start or end with punctuation", () => {
    const mask = buildMasker([
      { original: "(+91) 98765 43210", token: "<PHONE_1>" },
      { original: "-----BEGIN PRIVATE KEY-----", token: "<API_KEY_1>" }
    ])!;
    expect(mask("call (+91) 98765 43210 now")).toBe("call <PHONE_1> now");
    expect(mask("key -----BEGIN PRIVATE KEY----- x")).toBe("key <API_KEY_1> x");
  });

  it("returns null when there is nothing worth masking", () => {
    expect(buildMasker([])).toBeNull();
    expect(buildMasker([{ original: "ab", token: "<X_1>" }])).toBeNull(); // too short to risk
    expect(buildMasker([{ original: "   ", token: "<X_1>" }])).toBeNull();
  });

  it("swaps a value for its token and leaves the rest of the sentence alone", () => {
    const mask = buildMasker([{ original: "ABCDE1234F", token: "<PAN_03dec1>" }])!;
    expect(mask("My PAN is ABCDE1234F, thanks.")).toBe("My PAN is <PAN_03dec1>, thanks.");
  });

  it("replaces every occurrence, including the same value repeated", () => {
    const mask = buildMasker([{ original: "ABCDE1234F", token: "<PAN_a>" }])!;
    expect(mask("ABCDE1234F and again ABCDE1234F")).toBe("<PAN_a> and again <PAN_a>");
  });

  it("handles different spellings of one identity, each with its own original", () => {
    const mask = buildMasker([
      { original: "1234 5678 9012", token: "<AADHAAR_192e96>" },
      { original: "1234-5678-9012", token: "<AADHAAR_192e96>" }
    ])!;
    expect(mask("A: 1234 5678 9012, B: 1234-5678-9012")).toBe("A: <AADHAAR_192e96>, B: <AADHAAR_192e96>");
  });

  it("still matches when the page turned the value's spaces into non-breaking spaces", () => {
    const mask = buildMasker([{ original: "1234 5678 9012", token: "<AADHAAR_1>" }])!;
    expect(mask(`Aadhaar: 1234${NBSP}5678${NBSP}9012.`)).toBe("Aadhaar: <AADHAAR_1>.");
  });

  it("still matches when the page collapsed or widened whitespace inside the value", () => {
    const mask = buildMasker([{ original: "0012 3456 7890 1234", token: "<BANK_ACCOUNT_9>" }])!;
    expect(mask("joint 0012  3456\t7890 1234 acct")).toBe("joint <BANK_ACCOUNT_9> acct");
  });

  it("treats regex metacharacters in a value literally", () => {
    const mask = buildMasker([
      { original: "+91 98765 43210", token: "<PHONE_4fbc53>" },
      { original: "rahul.verma@example.com", token: "<EMAIL_f48b6a>" }
    ])!;
    expect(mask("call +91 98765 43210 or rahul.verma@example.com")).toBe("call <PHONE_4fbc53> or <EMAIL_f48b6a>");
    // The '.' in the email must not act as a wildcard.
    expect(mask("rahulXverma@example.com")).toBe("rahulXverma@example.com");
  });

  it("is case-sensitive: a different casing is a different original", () => {
    const mask = buildMasker([{ original: "abcde1234f", token: "<PAN_x>" }])!;
    expect(mask("abcde1234f ABCDE1234F")).toBe("<PAN_x> ABCDE1234F");
  });

  it("prefers the longer value when one original contains another", () => {
    const mask = buildMasker([
      { original: "50100123456789", token: "<BANK_ACCOUNT_long>" },
      { original: "0100123456", token: "<BANK_ACCOUNT_short>" }
    ])!;
    expect(mask("acct 50100123456789 ok")).toBe("acct <BANK_ACCOUNT_long> ok");
  });

  it("is idempotent: masking already-masked text changes nothing", () => {
    const mask = buildMasker([{ original: "ABCDE1234F", token: "<PAN_03dec1>" }])!;
    const once = mask("PAN ABCDE1234F");
    expect(mask(once)).toBe(once);
  });

  it("leaves unrelated numbers and text untouched", () => {
    const mask = buildMasker([{ original: "50100123456789", token: "<BANK_ACCOUNT_1>" }])!;
    const untouched = "assessment year 2024-25, ₹18,450, ticket #48213, IFSC HDFC0001234";
    expect(mask(untouched)).toBe(untouched);
  });

  it("masks Devanagari-digit values", () => {
    const mask = buildMasker([{ original: "१२३४ ५६७८ ९०१२", token: "<AADHAAR_192e96>" }])!;
    expect(mask("आधार: १२३४ ५६७८ ९०१२.")).toBe("आधार: <AADHAAR_192e96>.");
  });
});
