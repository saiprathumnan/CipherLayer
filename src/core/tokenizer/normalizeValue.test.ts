import { describe, expect, it } from "vitest";
import { normalizeValue } from "./normalizeValue";

describe("normalizeValue", () => {
  it("PAN: strips separators and uppercases", () => {
    expect(normalizeValue("PAN", "ABCDE1234F")).toBe("ABCDE1234F");
    expect(normalizeValue("PAN", "abcde-1234-f")).toBe("ABCDE1234F");
    expect(normalizeValue("PAN", "A B C D E 1 2 3 4 F")).toBe("ABCDE1234F");
  });

  it("AADHAAR: strips separators only", () => {
    expect(normalizeValue("AADHAAR", "2345 6789 0123")).toBe("234567890123");
    expect(normalizeValue("AADHAAR", "2345-6789-0123")).toBe("234567890123");
  });

  it("AADHAAR: also strips dots and folds native-script digits to ASCII", () => {
    expect(normalizeValue("AADHAAR", "1234.5678.9012")).toBe("123456789012");
    expect(normalizeValue("AADHAAR", "१२३४ ५६७८ ९०१२")).toBe("123456789012"); // Devanagari
  });

  it("BANK_ACCOUNT: strips separators", () => {
    expect(normalizeValue("BANK_ACCOUNT", "0012 3456 7890 1234")).toBe("0012345678901234");
    expect(normalizeValue("BANK_ACCOUNT", "0012-3456-7890-1234")).toBe("0012345678901234");
  });

  it("PAN: a Cyrillic lookalike letter maps to the same identifier as the Latin one", () => {
    expect(normalizeValue("PAN", "ABCDЕ1234F")).toBe("ABCDE1234F"); // Cyrillic Е
  });

  it("EMAIL: does NOT fold lookalikes — a homograph address is a different address", () => {
    expect(normalizeValue("EMAIL", "sаi@example.com")).not.toBe("sai@example.com"); // Cyrillic а
  });

  it("PHONE: strips separators and a leading +91 or 0", () => {
    expect(normalizeValue("PHONE", "+91 98765 43210")).toBe("9876543210");
    expect(normalizeValue("PHONE", "9876543210")).toBe("9876543210");
  });

  it("EMAIL: trims and lowercases", () => {
    expect(normalizeValue("EMAIL", "  Sai.P@Example.COM  ")).toBe("sai.p@example.com");
  });

  it("API_KEY: left byte-for-byte untouched", () => {
    expect(normalizeValue("API_KEY", "sk-ABC-def-123")).toBe("sk-ABC-def-123");
  });

  it("differently-formatted values for the same identifier normalize identically", () => {
    expect(normalizeValue("PAN", "ABCDE1234F")).toBe(normalizeValue("PAN", "ABCDE-1234-F"));
    expect(normalizeValue("AADHAAR", "234567890123")).toBe(normalizeValue("AADHAAR", "2345 6789 0123"));
  });
});
