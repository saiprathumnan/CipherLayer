import { describe, expect, it } from "vitest";
import { hmacHex, hmacTokenProvider, importHmacKey } from "./hmac";

async function makeKey(seed: number): Promise<CryptoKey> {
  const bytes = new Uint8Array(32).map((_, i) => (i + seed) % 256);
  return importHmacKey(bytes);
}

describe("hmacTokenProvider", () => {
  it("is deterministic: same key + same value -> same suffix", async () => {
    const key = await makeKey(1);
    const getSuffix = hmacTokenProvider(key);
    const a = await getSuffix("PAN", "ABCDE1234F", "ABCDE1234F");
    const b = await getSuffix("PAN", "ABCDE1234F", "ABCDE1234F");
    expect(a).toBe(b);
  });

  it("differs for different values under the same key", async () => {
    const key = await makeKey(1);
    const getSuffix = hmacTokenProvider(key);
    const a = await getSuffix("PAN", "ABCDE1234F", "ABCDE1234F");
    const b = await getSuffix("PAN", "ZZZZZ9999Z", "ZZZZZ9999Z");
    expect(a).not.toBe(b);
  });

  it("differs for the same value under different keys", async () => {
    const keyA = await makeKey(1);
    const keyB = await makeKey(2);
    const a = await hmacTokenProvider(keyA)("PAN", "ABCDE1234F", "ABCDE1234F");
    const b = await hmacTokenProvider(keyB)("PAN", "ABCDE1234F", "ABCDE1234F");
    expect(a).not.toBe(b);
  });

  it("produces a 8-character lowercase hex suffix", async () => {
    const key = await makeKey(1);
    const suffix = await hmacTokenProvider(key)("AADHAAR", "234567890123", "2345 6789 0123");
    expect(suffix).toMatch(/^[0-9a-f]{8}$/);
  });

  it("the data type is part of the signed input: the same digits under two types get different suffixes", async () => {
    const getSuffix = hmacTokenProvider(await makeKey(1));
    expect(await getSuffix("PHONE", "9876543210", "9876543210")).not.toBe(await getSuffix("BANK_ACCOUNT", "9876543210", "9876543210"));
  });

  it("hmacHex returns the full 64-character digest and the suffix is its prefix", async () => {
    const key = await makeKey(1);
    const full = await hmacHex(key, "PAN", "ABCDE1234F");
    expect(full).toMatch(/^[0-9a-f]{64}$/);
    expect(full.startsWith(await hmacTokenProvider(key)("PAN", "ABCDE1234F", "ABCDE1234F"))).toBe(true);
  });

  it("imports as non-extractable", async () => {
    const key = await makeKey(1);
    expect(key.extractable).toBe(false);
  });
});
