import type { TokenSuffixProvider } from "./types";

const SUFFIX_BYTES = 4; // 4 bytes -> 8 hex chars, the same length as the HMAC provider's suffix

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Mode A — a fresh random suffix every call. Maximizes privacy (no
 * relationship between the same value's tokens across calls) at the cost of
 * consistency. Not used by the extension today (the vault uses the HMAC
 * provider); kept as the non-linkable alternative.
 */
export function randomTokenProvider(): TokenSuffixProvider {
  return async () => toHex(crypto.getRandomValues(new Uint8Array(SUFFIX_BYTES)));
}
