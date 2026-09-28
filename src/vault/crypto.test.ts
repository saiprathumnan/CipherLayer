import { describe, expect, it } from "vitest";
import { decryptValue, encryptValue } from "./crypto";

async function generateAesKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

describe("encryptValue / decryptValue", () => {
  it("round-trips plaintext through encrypt then decrypt", async () => {
    const key = await generateAesKey();
    const encrypted = await encryptValue(key, "ABCDE1234F");
    const decrypted = await decryptValue(key, encrypted);
    expect(decrypted).toBe("ABCDE1234F");
  });

  it("uses a fresh random IV each call, so ciphertext differs for identical plaintext", async () => {
    const key = await generateAesKey();
    const a = await encryptValue(key, "same value");
    const b = await encryptValue(key, "same value");
    expect(a.ivB64).not.toBe(b.ivB64);
    expect(a.ciphertextB64).not.toBe(b.ciphertextB64);
  });

  it("fails to decrypt with the wrong key", async () => {
    const key = await generateAesKey();
    const wrongKey = await generateAesKey();
    const encrypted = await encryptValue(key, "secret value");
    await expect(decryptValue(wrongKey, encrypted)).rejects.toThrow();
  });

  it("fails to decrypt tampered ciphertext (authenticated encryption)", async () => {
    const key = await generateAesKey();
    const encrypted = await encryptValue(key, "secret value");
    const tampered = { ...encrypted, ciphertextB64: encrypted.ciphertextB64.slice(0, -4) + "AAAA" };
    await expect(decryptValue(key, tampered)).rejects.toThrow();
  });

  it("handles Unicode plaintext correctly", async () => {
    const key = await generateAesKey();
    const original = "साई — sensitive données 🔒";
    const encrypted = await encryptValue(key, original);
    expect(await decryptValue(key, encrypted)).toBe(original);
  });
});
