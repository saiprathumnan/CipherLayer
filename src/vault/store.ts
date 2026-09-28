import type { DataType } from "@core/detector/types";
import type { EncryptedValue } from "./crypto";

// Entry ciphertext lives in chrome.storage.local, NOT IndexedDB — unlike
// the CryptoKeys (keys.ts), these are plain JSON-serializable strings, and
// chrome.storage.local is simpler and already permission-declared. Each
// entry is its own top-level key (`vault:TYPE_suffix`) rather than one big
// array blob, specifically to avoid read-modify-write races: two
// detections landing back-to-back would otherwise risk one write clobbering
// the other's append to the same array.
//
// Entries are only written when the user has enabled reverse mapping
// (see vault/index.ts): with it off, nothing here is ever stored.

export interface VaultEntry extends EncryptedValue {
  /** 1 = original format (no fingerprint); 2 = carries `fp`. */
  version: 1 | 2;
  type: DataType;
  createdAt: string; // ISO 8601
  /**
   * The full 64-hex HMAC of the value (see tokenizer/hmac.ts hmacHex). Lets the
   * vault tell "this suffix is already mine" from "a DIFFERENT value has the
   * same short suffix" without decrypting anything. Useless without the HMAC key.
   */
  fp?: string;
}

function storageKey(type: DataType, suffix: string): string {
  return `vault:${type}_${suffix}`;
}

export async function getEntry(type: DataType, suffix: string): Promise<VaultEntry | undefined> {
  const key = storageKey(type, suffix);
  const result = await chrome.storage.local.get(key);
  return result[key] as VaultEntry | undefined;
}

export async function putEntry(type: DataType, suffix: string, entry: VaultEntry): Promise<void> {
  const key = storageKey(type, suffix);
  await chrome.storage.local.set({ [key]: entry });
}
