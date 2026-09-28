import type { TokenSuffixProvider } from "./types";

/**
 * Hex characters of the HMAC used in a token: 8 = 32 bits. Two different values
 * of the same type collide with 50% probability at roughly 77 000 distinct
 * values (it was 6 characters = 24 bits, ~4 800 values, which pentest measured
 * as a real risk once reverse mapping is on). The vault additionally detects
 * and resolves a collision when it stores anything — see vault/index.ts.
 */
export const TOKEN_SUFFIX_LENGTH = 8;

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Imports raw key bytes as a non-extractable HMAC CryptoKey. Non-extractable
 * means the raw bytes can never be read back out of the key object via the
 * WebCrypto API after this call — only used for sign operations. The vault
 * is responsible for generating and persisting the key itself; this module
 * only ever sees raw bytes transiently here (and in tests).
 */
export async function importHmacKey(rawKeyBytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    rawKeyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false, // non-extractable
    ["sign"]
  );
}

/**
 * The full 64-hex-character HMAC-SHA256 of the value, keyed by the per-install
 * secret. The data type is part of the signed input (separated by a NUL, which
 * cannot appear in a normalized value), so the same digits under two types —
 * a phone number that is also an account number — do not share a suffix and
 * so cannot be linked by comparing tokens.
 */
export async function hmacHex(key: CryptoKey, type: string, normalizedValue: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${type}\u0000${normalizedValue}`);
  return toHex(await crypto.subtle.sign("HMAC", key, bytes));
}

/**
 * HMAC-SHA256(secret_key, type || 0x00 || normalized_value), truncated to
 * TOKEN_SUFFIX_LENGTH hex characters. The same input always produces the same
 * suffix under a given key, without ever exposing a plain hash of the value
 * (which, for low-entropy inputs like a 10-digit phone number, would be
 * brute-forceable — the reason for not using bare SHA-256).
 */
export function hmacTokenProvider(key: CryptoKey): TokenSuffixProvider {
  return async (type, normalizedValue) => (await hmacHex(key, type, normalizedValue)).slice(0, TOKEN_SUFFIX_LENGTH);
}
