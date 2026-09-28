import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// fake-indexeddb's `indexedDB` global persists data across the whole test
// file (only vi.resetModules() resets JS module state, not the underlying
// database) — so each test explicitly wipes the database first. Without
// this, e.g. the "concurrent callers don't race" test would silently
// degrade into testing concurrent READS of an already-created key (from an
// earlier test) instead of the actual race it's meant to catch: two
// concurrent GENERATIONS before any key exists yet.
const DB_NAME = "cipherlayer-vault-keys"; // must match keys.ts's internal constant

function deleteDb(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve(); // no open connections in these tests; shouldn't happen
  });
}

beforeEach(async () => {
  vi.resetModules();
  await deleteDb();
});

describe("getOrCreateAesKey / getOrCreateHmacKey", () => {
  it("generates a non-extractable key on first call", async () => {
    const { getOrCreateAesKey } = await import("./keys");
    const key = await getOrCreateAesKey();
    expect(key.type).toBe("secret");
    expect(key.extractable).toBe(false);
    expect(key.algorithm.name).toBe("AES-GCM");
  });

  it("returns a functionally identical key across repeated calls in the same worker lifetime", async () => {
    const { getOrCreateAesKey } = await import("./keys");
    const { encryptValue, decryptValue } = await import("./crypto");

    const first = await getOrCreateAesKey();
    const second = await getOrCreateAesKey();

    const encrypted = await encryptValue(first, "round trip via the second call's key");
    expect(await decryptValue(second, encrypted)).toBe("round trip via the second call's key");
  });

  it("persists across a fresh module load (simulating a service worker restart)", async () => {
    const first = await import("./keys");
    const firstKey = await first.getOrCreateHmacKey();
    const firstSig = await crypto.subtle.sign("HMAC", firstKey, new TextEncoder().encode("probe"));

    vi.resetModules(); // do NOT delete the DB here — that's the point of this test

    const second = await import("./keys");
    const secondKey = await second.getOrCreateHmacKey();
    const secondSig = await crypto.subtle.sign("HMAC", secondKey, new TextEncoder().encode("probe"));

    expect(new Uint8Array(secondSig)).toEqual(new Uint8Array(firstSig));
  });

  it("AES and HMAC keys are independent (different algorithms, not interchangeable)", async () => {
    const { getOrCreateAesKey, getOrCreateHmacKey } = await import("./keys");
    const aesKey = await getOrCreateAesKey();
    const hmacKey = await getOrCreateHmacKey();
    expect(aesKey.algorithm.name).toBe("AES-GCM");
    expect(hmacKey.algorithm.name).toBe("HMAC");
  });

  it("concurrent first-time callers don't race into generating two different keys", async () => {
    const { getOrCreateHmacKey } = await import("./keys");
    const [a, b] = await Promise.all([getOrCreateHmacKey(), getOrCreateHmacKey()]);

    const sigA = await crypto.subtle.sign("HMAC", a, new TextEncoder().encode("probe"));
    const sigB = await crypto.subtle.sign("HMAC", b, new TextEncoder().encode("probe"));
    expect(new Uint8Array(sigA)).toEqual(new Uint8Array(sigB));
  });
});
