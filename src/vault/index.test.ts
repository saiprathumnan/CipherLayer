import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeChromeStorage } from "./testUtils/fakeChromeStorage";

const DB_NAME = "cipherlayer-vault-keys"; // must match keys.ts's internal constant

function deleteDb(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  vi.resetModules();
  vi.doUnmock("@core/tokenizer/hmac");
  await deleteDb();
  installFakeChromeStorage(); // fresh in-memory chrome.storage.local per test too
});

async function enableReverseMapping(): Promise<void> {
  const { updateSettings } = await import("./settings");
  await updateSettings({ reverseMappingEnabled: true });
}

async function storedVaultKeys(): Promise<string[]> {
  return Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("vault:"));
}

describe("vault getOrCreateToken — default mode (reverse mapping off)", () => {
  it("the same (type, normalizedValue) always yields the same 8-character token", async () => {
    const { getOrCreateToken } = await import("./index");
    const a = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    const b = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{8}$/);
  });

  it("differently-formatted input for the same identifier still yields the same token", async () => {
    const { getOrCreateToken } = await import("./index");
    const a = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    const b = await getOrCreateToken("PAN", "ABCDE1234F", "A B C D E 1 2 3 4 F"); // same normalized value, different as-typed form
    expect(a).toBe(b);
  });

  it("different values yield different tokens", async () => {
    const { getOrCreateToken } = await import("./index");
    const a = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    const b = await getOrCreateToken("PAN", "ZZZZZ9999Z", "ZZZZZ9999Z");
    expect(a).not.toBe(b);
  });

  it("the same digits under two data types get different tokens (no cross-type linkage)", async () => {
    const { getOrCreateToken } = await import("./index");
    const asPhone = await getOrCreateToken("PHONE", "9876543210", "9876543210");
    const asBank = await getOrCreateToken("BANK_ACCOUNT", "9876543210", "9876543210");
    expect(asPhone).not.toBe(asBank);
  });

  it("writes NOTHING to storage: no original, no ciphertext, no record at all", async () => {
    const { getOrCreateToken } = await import("./index");
    await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    await getOrCreateToken("EMAIL", "a@b.co", "a@b.co");
    expect(await storedVaultKeys()).toEqual([]);
    expect(JSON.stringify(await chrome.storage.local.get(null))).not.toContain("ABCDE1234F");
  });
});

describe("vault getOrCreateToken — reverse mapping on", () => {
  it("persists the encrypted original on first mint and doesn't rewrite it on repeat mints", async () => {
    await enableReverseMapping();
    const { getOrCreateToken } = await import("./index");
    const { getEntry } = await import("./store");

    const suffix = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    const firstEntry = await getEntry("PAN", suffix);
    expect(firstEntry).toBeDefined();
    expect(firstEntry!.version).toBe(2);
    expect(firstEntry!.fp).toMatch(/^[0-9a-f]{64}$/);

    await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    // Same ciphertext/IV proves the second call skipped re-encrypting.
    expect(await getEntry("PAN", suffix)).toEqual(firstEntry);
  });

  it("the stored record contains no plaintext of the value", async () => {
    await enableReverseMapping();
    const { getOrCreateToken } = await import("./index");
    await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    expect(JSON.stringify(await chrome.storage.local.get(null))).not.toContain("ABCDE1234F");
  });

  it("returns the same token in both modes for a value that was never in a collision", async () => {
    const { getOrCreateToken } = await import("./index");
    const off = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    await enableReverseMapping();
    expect(await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F")).toBe(off);
  });
});

describe("vault reverseLookup", () => {
  it("returns null when reverse mapping is disabled (the default)", async () => {
    const { getOrCreateToken, reverseLookup } = await import("./index");
    const suffix = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    expect(await reverseLookup("PAN", suffix)).toBeNull();
  });

  it("returns the original value once reverse mapping is enabled and the value was stored while it was on", async () => {
    await enableReverseMapping();
    const { getOrCreateToken, reverseLookup } = await import("./index");
    const suffix = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    expect(await reverseLookup("PAN", suffix)).toBe("ABCDE1234F");
  });

  it("returns null for a token that was never minted", async () => {
    await enableReverseMapping();
    const { reverseLookup } = await import("./index");
    expect(await reverseLookup("PAN", "ffffffff")).toBeNull();
  });
});

describe("F-06 — two different values whose short suffixes collide never restore each other", () => {
  // Force a collision deterministically: both values get an HMAC that starts
  // with the same 8 characters and differs afterwards.
  const A_FULL = "aaaaaaaa" + "1".repeat(56);
  const B_FULL = "aaaaaaaa" + "2".repeat(56);

  async function loadWithForcedCollision() {
    vi.resetModules();
    vi.doMock("@core/tokenizer/hmac", async (importOriginal) => {
      const actual = await importOriginal<typeof import("@core/tokenizer/hmac")>();
      return { ...actual, hmacHex: async (_key: CryptoKey, _type: string, value: string) => (value === "value-A" ? A_FULL : B_FULL) };
    });
    await enableReverseMapping();
    return import("./index");
  }

  it("gives the second value a longer token and restores each to its own original", async () => {
    const { getOrCreateToken, reverseLookup } = await loadWithForcedCollision();

    const tokenA = await getOrCreateToken("PAN", "value-A", "ORIGINAL-A");
    const tokenB = await getOrCreateToken("PAN", "value-B", "ORIGINAL-B");

    expect(tokenA).toBe("aaaaaaaa");
    expect(tokenB).not.toBe(tokenA);
    expect(tokenB.startsWith("aaaaaaaa")).toBe(true);
    expect(tokenB.length).toBeGreaterThan(8);

    expect(await reverseLookup("PAN", tokenA)).toBe("ORIGINAL-A");
    expect(await reverseLookup("PAN", tokenB)).toBe("ORIGINAL-B");
  });

  it("is stable: asking again for either value returns the same token as before", async () => {
    const { getOrCreateToken } = await loadWithForcedCollision();
    const a1 = await getOrCreateToken("PAN", "value-A", "ORIGINAL-A");
    const b1 = await getOrCreateToken("PAN", "value-B", "ORIGINAL-B");
    expect(await getOrCreateToken("PAN", "value-A", "ORIGINAL-A")).toBe(a1);
    expect(await getOrCreateToken("PAN", "value-B", "ORIGINAL-B")).toBe(b1);
  });
});

describe("F-09 — the vault stops writing before it can fill chrome.storage", () => {
  it("refuses a new entry once the stored size passes the cap (so sanitizing fails closed, not the whole quota)", async () => {
    await enableReverseMapping();
    const { getOrCreateToken, VaultFullError, VAULT_MAX_BYTES } = await import("./index");
    (chrome.storage.local as unknown as { getBytesInUse: () => Promise<number> }).getBytesInUse = async () => VAULT_MAX_BYTES + 1;

    await expect(getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F")).rejects.toBeInstanceOf(VaultFullError);
    expect(await storedVaultKeys()).toEqual([]);
  });

  it("still returns a token for an already-stored value when the vault is full (no write is needed)", async () => {
    await enableReverseMapping();
    const { getOrCreateToken, VAULT_MAX_BYTES } = await import("./index");
    const first = await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F");
    (chrome.storage.local as unknown as { getBytesInUse: () => Promise<number> }).getBytesInUse = async () => VAULT_MAX_BYTES + 1;
    expect(await getOrCreateToken("PAN", "ABCDE1234F", "ABCDE1234F")).toBe(first);
  });
});
