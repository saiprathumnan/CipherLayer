import type { DataType } from "@core/detector/types";
import { hmacHex, TOKEN_SUFFIX_LENGTH } from "@core/tokenizer/hmac";
import { getOrCreateAesKey, getOrCreateHmacKey } from "./keys";
import { encryptValue, decryptValue } from "./crypto";
import { getEntry, putEntry, type VaultEntry } from "./store";
import { getSettings } from "./settings";

export type { VaultEntry } from "./store";
export type { CipherLayerSettings } from "./settings";
export { getSettings, updateSettings } from "./settings";

/**
 * Suffix lengths tried in order when a stored entry already belongs to a
 * DIFFERENT value. 64 is the whole HMAC, which cannot collide.
 */
const SUFFIX_LENGTHS = [TOKEN_SUFFIX_LENGTH, 12, 16, 24, 64];

/**
 * chrome.storage.local allows about 10 MB. Stop writing well short of it, so a
 * runaway or hostile burst of new values can never fill the quota and make every
 * later sanitize (and so every later send) fail.
 */
export const VAULT_MAX_BYTES = 8 * 1024 * 1024;

export class VaultFullError extends Error {
  constructor() {
    super("vault is full");
  }
}

async function assertRoom(): Promise<void> {
  const local = chrome.storage.local as { getBytesInUse?: (keys?: null) => Promise<number> };
  if (typeof local.getBytesInUse !== "function") return;
  if ((await local.getBytesInUse(null)) > VAULT_MAX_BYTES) throw new VaultFullError();
}

/**
 * The token suffix for a value.
 *
 * DEFAULT (reverse mapping off): stateless. The suffix is a pure function of
 * (type, normalized value) under a per-install secret key, so the same value
 * always gets the same placeholder — and NOTHING about the value is written to
 * disk. Nothing needs the original back unless the user opted in to restoring
 * it, so storing it would only be sensitive data at rest for no benefit.
 *
 * REVERSE MAPPING ON: additionally persists an AES-256-GCM encrypted copy of
 * the original under `vault:TYPE_suffix`, so it can be shown again locally. A
 * stored entry carries the value's full HMAC (`fp`); if another value already
 * holds this short suffix the longer one is used instead, so two different
 * values can never restore each other.
 */
export async function getOrCreateToken(type: DataType, normalizedValue: string, originalValue: string): Promise<string> {
  const hmacKey = await getOrCreateHmacKey();
  const fingerprint = await hmacHex(hmacKey, type, normalizedValue);

  const settings = await getSettings();
  if (!settings.reverseMappingEnabled) {
    return fingerprint.slice(0, TOKEN_SUFFIX_LENGTH);
  }

  for (const length of SUFFIX_LENGTHS) {
    const suffix = fingerprint.slice(0, length);
    const existing = await getEntry(type, suffix);

    if (!existing) {
      await assertRoom();
      const aesKey = await getOrCreateAesKey();
      const encrypted = await encryptValue(aesKey, originalValue);
      const entry: VaultEntry = { version: 2, type, createdAt: new Date().toISOString(), fp: fingerprint, ...encrypted };
      await putEntry(type, suffix, entry);
      return suffix;
    }

    // Same value (a version-1 entry has no fingerprint; it predates this check). Otherwise a different
    // value owns this short suffix and the next, longer one is tried.
    if (existing.fp === undefined || existing.fp === fingerprint) return suffix;
  }

  return fingerprint;
}

/**
 * Decrypts a token back to its original value — gated on the opt-in
 * setting even though the caller already knows the type/suffix; the
 * gate belongs here, not at the call site, so there's exactly one place
 * that can ever leak a decrypted value.
 */
export async function reverseLookup(type: DataType, suffix: string): Promise<string | null> {
  const settings = await getSettings();
  if (!settings.reverseMappingEnabled) return null;

  const entry = await getEntry(type, suffix);
  if (!entry) return null;

  const aesKey = await getOrCreateAesKey();
  return decryptValue(aesKey, entry);
}
