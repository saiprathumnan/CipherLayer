import { describe, expect, it, vi } from "vitest";
import { detect } from "../detector";
import { sanitize } from "./index";
import { randomTokenProvider } from "../tokenizer/random";
import { hmacTokenProvider, importHmacKey } from "../tokenizer/hmac";

describe("sanitize — prompt integrity (§24)", () => {
  it("changes only the detected span, nothing else", async () => {
    const text = "My PAN is ABCDE1234F. Explain how to store it securely.";
    const detections = detect(text);
    const { sanitizedText } = await sanitize(text, detections, randomTokenProvider());

    expect(sanitizedText.startsWith("My PAN is <PAN_")).toBe(true);
    expect(sanitizedText.endsWith(">. Explain how to store it securely.")).toBe(true);
  });

  it("handles multiple detections and preserves everything between them", async () => {
    const text = "PAN ABCDE1234F, email sai@example.com, phone 9876543210.";
    const detections = detect(text);
    const { sanitizedText } = await sanitize(text, detections, randomTokenProvider());

    expect(sanitizedText).toMatch(/^PAN <PAN_[0-9a-f]{8}>, email <EMAIL_[0-9a-f]{8}>, phone <PHONE_[0-9a-f]{8}>\.$/);
  });

  it("returns the original text unchanged when nothing is detected", async () => {
    const text = "Nothing sensitive here.";
    const { sanitizedText, replacements } = await sanitize(text, detect(text), randomTokenProvider());
    expect(sanitizedText).toBe(text);
    expect(replacements).toHaveLength(0);
  });

  it("never leaks the original value into the sanitized text", async () => {
    const text = "My PAN is ABCDE1234F.";
    const { sanitizedText, replacements } = await sanitize(text, detect(text), randomTokenProvider());
    expect(sanitizedText).not.toContain("ABCDE1234F");
    expect(replacements[0]?.originalValue).toBe("ABCDE1234F");
  });
});

describe("sanitize — HMAC mode consistency (§19)", () => {
  it("the same value gets the same token across two separate sanitize calls", async () => {
    const key = await importHmacKey(new Uint8Array(32).fill(7));
    const getSuffix = hmacTokenProvider(key);

    const first = await sanitize("PAN: ABCDE1234F", detect("PAN: ABCDE1234F"), getSuffix);
    const second = await sanitize("Earlier PAN ABCDE1234F was mentioned.", detect("Earlier PAN ABCDE1234F was mentioned."), getSuffix);

    expect(first.replacements[0]?.token).toBe(second.replacements[0]?.token);
  });

  it("stays consistent even when the value's formatting differs between messages", async () => {
    const key = await importHmacKey(new Uint8Array(32).fill(7));
    const getSuffix = hmacTokenProvider(key);

    const plain = await sanitize("Aadhaar 234567890123", detect("Aadhaar 234567890123"), getSuffix);
    const grouped = await sanitize("Aadhaar 2345 6789 0123", detect("Aadhaar 2345 6789 0123"), getSuffix);

    expect(plain.replacements[0]?.token).toBe(grouped.replacements[0]?.token);
  });
});

describe("sanitize — token minting is concurrent, not serial", () => {
  const TEXT = "PAN ABCDE1234F, Aadhaar 1234 5678 9012, account number 50100123456789.";

  it("asks for every token at once rather than one after another", async () => {
    let inFlight = 0;
    let peak = 0;
    const slowProvider = async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight -= 1;
      return "aaaaaa";
    };

    await sanitize(TEXT, detect(TEXT), slowProvider);
    expect(peak).toBe(3); // all three detections were in flight together
  });

  it("puts each token in the right place even when lookups finish out of order", async () => {
    // Later detections resolve FIRST — output must still line up by position.
    const delays: Record<string, number> = { PAN: 30, AADHAAR: 15, BANK_ACCOUNT: 0 };
    const provider = async (type: string) => {
      await new Promise((r) => setTimeout(r, delays[type] ?? 0));
      return `${type.toLowerCase().slice(0, 3)}${"0".repeat(3)}`;
    };

    const { sanitizedText } = await sanitize(TEXT, detect(TEXT), provider);
    expect(sanitizedText).toBe("PAN <PAN_pan000>, Aadhaar <AADHAAR_aad000>, account number <BANK_ACCOUNT_ban000>.");
  });

  it("looks a repeated value up once, however many ways it was written", async () => {
    const text = "Aadhaar 1234 5678 9012 also written 1234-5678-9012 and 123456789012.";
    const calls: string[] = [];
    const provider = async (_type: string, normalized: string) => {
      calls.push(normalized);
      return "abc123";
    };

    const { sanitizedText, replacements } = await sanitize(text, detect(text), provider);
    expect(replacements).toHaveLength(3);
    expect(calls).toEqual(["123456789012"]); // one lookup for three spellings
    expect(sanitizedText).toBe("Aadhaar <AADHAAR_abc123> also written <AADHAAR_abc123> and <AADHAAR_abc123>.");
  });

  it("rejects a bad input BEFORE minting any token", async () => {
    const [first, second] = detect("ABCDE1234F ZZZZZ9999Z");
    const provider = vi.fn(async () => "abc123");
    await expect(sanitize("ABCDE1234F ZZZZZ9999Z", [second!, first!], provider)).rejects.toThrow();
    expect(provider).not.toHaveBeenCalled();
  });

  it("propagates a lookup failure instead of emitting a half-sanitized message", async () => {
    const failing = async (type: string) => {
      if (type === "AADHAAR") throw new Error("vault down");
      return "abc123";
    };
    await expect(sanitize(TEXT, detect(TEXT), failing)).rejects.toThrow("vault down");
  });
});

describe("sanitize — contract enforcement", () => {
  it("throws if detections are not sorted/non-overlapping", async () => {
    const text = "ABCDE1234F ABCDE1234F";
    const [first, second] = detect(text + " ABCDE1234F"); // two independent PANs, out of order on purpose
    await expect(sanitize(text, [second!, first!], randomTokenProvider())).rejects.toThrow();
  });
});
