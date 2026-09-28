import { describe, expect, it } from "vitest";
import { detect } from "./index";

describe("detect — PAN", () => {
  it("detects a plain PAN with context", () => {
    const results = detect("My PAN is ABCDE1234F.");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ type: "PAN", value: "ABCDE1234F", confidenceLevel: "HIGH" });
  });

  it("detects a PAN-shaped value with no context at all", () => {
    // §7: "looks sensitive → protect it", regardless of whether it's real.
    const results = detect("Random code: ABCDE1234F today.");
    expect(results.some((r) => r.type === "PAN" && r.value === "ABCDE1234F")).toBe(true);
  });

  it("does not match a 4-letter / 5-digit near-miss", () => {
    const results = detect("Code ABCD12345 is not a PAN.");
    expect(results.some((r) => r.type === "PAN")).toBe(false);
  });

  it("does not fire on ordinary prose", () => {
    expect(detect("The quick brown fox jumps over the lazy dog.")).toHaveLength(0);
  });

  it("adversarial: single spaces between every character", () => {
    const results = detect("PAN: A B C D E 1 2 3 4 F");
    expect(results.some((r) => r.type === "PAN")).toBe(true);
  });

  it("adversarial: hyphen-separated groups", () => {
    const results = detect("PAN: ABCDE-1234-F");
    expect(results.some((r) => r.type === "PAN")).toBe(true);
  });

  it("adversarial: Cyrillic homoglyph in place of a Latin letter", () => {
    const results = detect("PAN: ABCDЕ1234F"); // Cyrillic Е (U+0415)
    const pan = results.find((r) => r.type === "PAN");
    expect(pan).toBeDefined();
    // Reported value must be the ORIGINAL text (with the homoglyph), not
    // the normalized form — the sanitizer needs to replace what's actually there.
    expect(pan?.value).toBe("ABCDЕ1234F");
  });
});

describe("detect — AADHAAR", () => {
  it("detects a grouped Aadhaar-like number with context", () => {
    const results = detect("Aadhaar: 2345 6789 0123");
    expect(results.some((r) => r.type === "AADHAAR" && r.value === "2345 6789 0123")).toBe(true);
  });

  it("detects an ungrouped 12-digit Aadhaar-like number", () => {
    const results = detect("Aadhaar number 234567890123 on file.");
    expect(results.some((r) => r.type === "AADHAAR")).toBe(true);
  });

  it("does not match an 11-digit number", () => {
    const results = detect("Reference 23456789012 attached.");
    expect(results.some((r) => r.type === "AADHAAR")).toBe(false);
  });

  // Regression: §7 says protection must never depend on the value being
  // real. 1234 5678 9012 is the canonical fake Aadhaar and was leaking
  // because the pattern only accepted a leading 2-9.
  it("detects a fake-looking Aadhaar that starts with 1", () => {
    const results = detect("My Aadhaar number is 1234 5678 9012.");
    expect(results.some((r) => r.type === "AADHAAR" && r.value === "1234 5678 9012")).toBe(true);
  });

  it("detects a 12-digit number starting with 0 or 1, even with no context", () => {
    expect(detect("Order 012345678901 placed.").some((r) => r.type === "AADHAAR")).toBe(true);
    expect(detect("Please verify 1234 5678 9012 for me").some((r) => r.type === "AADHAAR")).toBe(true);
  });

  it.each(["1234 5678 9012", "1234-5678-9012", "1234.5678.9012", "1234 - 5678 - 9012", "123456789012"])(
    "detects the same Aadhaar written as %s",
    (written) => {
      const results = detect(`Aadhaar: ${written}`);
      expect(results.find((r) => r.type === "AADHAAR")?.value).toBe(written);
    }
  );

  // Every spelling people actually type, in every casing.
  it.each([
    "aadhaar", "Aadhaar", "AADHAAR", "aadhar", "Aadhar", "AADHAR", "AaDhAr",
    "adhar", "Adhar", "ADHAR", "adhaar", "Adhaar", "ADHAAR", "aadhr", "UIDAI", "आधार"
  ])("recognizes the keyword %s as Aadhaar context", (keyword) => {
    // 10 digits is only ever Aadhaar via the keyword gate, so this fails
    // unless the spelling is recognized.
    const results = detect(`My ${keyword} number is 1234567890.`);
    expect(results.find((r) => r.value === "1234567890")?.type).toBe("AADHAAR");
  });

  it("detects the spec's 10-digit example when an Aadhaar keyword is nearby", () => {
    const results = detect("My Aadhaar number is 1234567890.");
    expect(results.some((r) => r.type === "AADHAAR" && r.value === "1234567890")).toBe(true);
  });

  it("does NOT treat a bare 10-digit number with no keyword as Aadhaar (spec §8.2: Order ID)", () => {
    expect(detect("Order ID: 1234567890").some((r) => r.type === "AADHAAR")).toBe(false);
  });

  it("detects Aadhaar written in native-script digits", () => {
    // Devanagari ०-९
    const text = "आधार: १२३४ ५६७८ ९०१२";
    const found = detect(text).find((r) => r.type === "AADHAAR");
    expect(found?.value).toBe("१२३४ ५६७८ ९०१२");
    expect(text.slice(found!.start, found!.end)).toBe("१२३४ ५६७८ ९०१२");
  });
});

describe("detect — PAN casing", () => {
  it.each(["ABCDE1234F", "abcde1234f", "Abcde1234f", "AbCdE1234f", "aBcDe1234F"])(
    "detects the PAN written as %s",
    (pan) => {
      expect(detect(`My PAN is ${pan}.`).find((r) => r.type === "PAN")?.value).toBe(pan);
    }
  );

  it.each(["PAN", "Pan", "pan", "PAN card", "pan no", "Permanent Account Number"])(
    "PAN is found with the label %s",
    (label) => {
      expect(detect(`${label}: ABCDE1234F`).some((r) => r.type === "PAN")).toBe(true);
    }
  );
});

describe("detect — BANK_ACCOUNT", () => {
  it.each([
    "My bank account number is 123456789012.",
    "Bank Account No: 12345678901",
    "A/C no. 001234567890123",
    "acct 9876543210123",
    "ACCOUNT NUMBER 1234 5678 9012 3456",
    "savings account: 123456789",
    "IFSC HDFC0001234, account 50100123456789"
  ])("detects a bank account in %j", (text) => {
    expect(detect(text).some((r) => r.type === "BANK_ACCOUNT")).toBe(true);
  });

  it("reports the full grouped number, not a fragment", () => {
    const found = detect("ACCOUNT NUMBER 1234 5678 9012 3456").find((r) => r.type === "BANK_ACCOUNT");
    expect(found?.value).toBe("1234 5678 9012 3456");
  });

  it("requires context: a bare long number is not a bank account", () => {
    expect(detect("Invoice 50100123456789 attached").some((r) => r.type === "BANK_ACCOUNT")).toBe(false);
  });

  it("does not match numbers outside 9-18 digits, even with context", () => {
    expect(detect("account 12345678").some((r) => r.type === "BANK_ACCOUNT")).toBe(false); // 8 digits
    expect(detect("account 1234567890123456789").some((r) => r.type === "BANK_ACCOUNT")).toBe(false); // 19 digits
  });

  it("labels a 12-digit number by the keyword that's actually next to it", () => {
    const bank = detect("Bank account number is 123456789012").find((r) => r.value === "123456789012");
    expect(bank?.type).toBe("BANK_ACCOUNT");
    const aadhaar = detect("Aadhaar number is 123456789012").find((r) => r.value === "123456789012");
    expect(aadhaar?.type).toBe("AADHAAR");
  });

  it("labels two adjacent identifiers separately, each by its own keyword", () => {
    const results = detect("account number is 123456789012 and aadhaar 234567890123");
    expect(results.find((r) => r.value === "123456789012")?.type).toBe("BANK_ACCOUNT");
    expect(results.find((r) => r.value === "234567890123")?.type).toBe("AADHAAR");
  });
});

describe("detect — labelling with several identifiers in one sentence", () => {
  it("keeps Aadhaar and phone distinct when both are near both keywords", () => {
    const results = detect("Aadhaar 1234 5678 9012 and phone 98765 43210");
    expect(results.find((r) => r.value === "1234 5678 9012")?.type).toBe("AADHAAR");
    expect(results.find((r) => r.value.includes("98765"))?.type).toBe("PHONE");
  });

  it("labels a phone-shaped number as Aadhaar when the Aadhaar keyword is right next to it", () => {
    expect(detect("aadhaar 9876543210").find((r) => r.value === "9876543210")?.type).toBe("AADHAAR");
  });
});

describe("detect — PHONE", () => {
  it("detects a bare 10-digit mobile number", () => {
    const results = detect("Call me at 9876543210.");
    expect(results.some((r) => r.type === "PHONE" && r.value.includes("9876543210"))).toBe(true);
  });

  it("detects a +91-prefixed, grouped number", () => {
    const results = detect("My number is +91 98765 43210.");
    expect(results.some((r) => r.type === "PHONE")).toBe(true);
  });

  it("does not match a landline-shaped short number", () => {
    const results = detect("Extension 12345 for support.");
    expect(results.some((r) => r.type === "PHONE")).toBe(false);
  });
});

describe("detect — EMAIL", () => {
  it("detects a standard email address", () => {
    const results = detect("Reach me at sai.prathumnan@example.com anytime.");
    expect(results.some((r) => r.type === "EMAIL" && r.value === "sai.prathumnan@example.com")).toBe(true);
  });

  it("does not match plain text with an @ but no domain", () => {
    expect(detect("ping @someone about this").some((r) => r.type === "EMAIL")).toBe(false);
  });
});

describe("detect — API_KEY", () => {
  it("detects a known-prefix provider key", () => {
    const key = "sk-ant-" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4".repeat(1);
    const results = detect(`Use this key: ${key}`);
    expect(results.some((r) => r.type === "API_KEY" && r.value === key)).toBe(true);
  });

  it("detects a generic high-entropy secret only when context is nearby", () => {
    const secret = "k7Qm2xVzP9wL4tRb8nYcZ1jH6fD3sA";
    const withContext = detect(`My api key is ${secret}`);
    const withoutContext = detect(`Here is a random string: ${secret}`);

    expect(withContext.some((r) => r.type === "API_KEY" && r.value === secret)).toBe(true);
    expect(withoutContext.some((r) => r.type === "API_KEY")).toBe(false);
  });

  it("does not flag an ordinary short word as a secret", () => {
    expect(detect("my api key is missing").some((r) => r.type === "API_KEY")).toBe(false);
  });
});

describe("detect — overlap resolution", () => {
  it("returns non-overlapping detections sorted by position", () => {
    const results = detect("PAN ABCDE1234F, email sai@example.com, phone 9876543210.");
    expect(results.map((r) => r.type)).toEqual(["PAN", "EMAIL", "PHONE"]);
    for (let i = 1; i < results.length; i++) {
      expect(results[i]!.start).toBeGreaterThanOrEqual(results[i - 1]!.end);
    }
  });
});
