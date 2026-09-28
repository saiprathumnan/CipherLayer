import type { TokenSuffixProvider } from "@core/tokenizer/types";

// Content scripts can't reach the vault's IndexedDB-backed keys directly
// (see vault/keys.ts) — this relays each request to the background service
// worker over chrome.runtime, which is the only context that ever holds a
// reference to the actual CryptoKey objects. If the relay throws (worker
// unreachable, vault error), the exception propagates up through
// sanitize() uncaught — which is intentional: chatgpt.ts's caller lets that
// surface as a failed sanitize-response, and main-world.ts's timeout-based
// fail-closed path takes over rather than a raw value ever going out.
/**
 * How long a resolved lookup is reused. Claude fires two requests (/title and
 * /completion) at the same moment carrying the same values; the second reuses
 * the first's lookups instead of repeating every round-trip to the worker.
 * The suffix is a pure function of (type, normalized value) under a key that
 * never changes, so reuse is always correct. Deliberately SHORT: the cache
 * keys contain normalized secret values, and §37/§51 say to keep secrets in
 * memory no longer than needed — this must not become a tab-lifetime store.
 */
export const SUFFIX_CACHE_TTL_MS = 10_000;

export function vaultTokenProvider(): TokenSuffixProvider {
  const cache = new Map<string, Promise<string>>();

  const request = async (type: string, normalizedValue: string, originalValue: string): Promise<string> => {
    const response = (await chrome.runtime.sendMessage({
      type: "cipherlayer/vault-get-or-create-token",
      dataType: type,
      normalizedValue,
      originalValue
    })) as { suffix?: string; error?: string };

    if (!response || typeof response.suffix !== "string") {
      throw new Error(response?.error ?? "vault: no suffix returned");
    }
    return response.suffix;
  };

  return (type, normalizedValue, originalValue) => {
    const key = `${type}\u0000${normalizedValue}`;
    const cached = cache.get(key);
    if (cached) return cached;

    const attempt = request(type, normalizedValue, originalValue).catch((err: unknown) => {
      cache.delete(key); // a failure must never be remembered — the next call retries
      throw err;
    });
    cache.set(key, attempt);
    setTimeout(() => cache.delete(key), SUFFIX_CACHE_TTL_MS);
    return attempt;
  };
}
