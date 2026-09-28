import type { DataType } from "../detector/types";

/**
 * Produces the opaque suffix used inside a token like `<PAN_a83f2c>`.
 * `normalizedValue` (see normalizeValue.ts) is what determines the output —
 * formatting differences must not change it. `originalValue` is passed
 * through only for providers that need to persist the as-typed value
 * (the vault — see vault/index.ts); random.ts and hmac.ts ignore it.
 * Async because both the HMAC and vault providers do Promise-based work
 * (WebCrypto, chrome.runtime messaging).
 */
export type TokenSuffixProvider = (type: DataType, normalizedValue: string, originalValue: string) => Promise<string>;
