# Cryptographic primitives

Every primitive actually used, with parameters as implemented. Sources: `src/core/tokenizer/hmac.ts`, `src/vault/crypto.ts`, `src/vault/keys.ts`.

Related: [overview](cryptographic-overview.md), [key management](key-management.md), [vault and tokens](vault-and-tokens.md), [official references](../reference/official-references.md#cryptography).

## AES-256-GCM (vault entries)

| Property | Value |
|---|---|
| Standard | AES: FIPS 197. GCM mode: NIST SP 800-38D |
| Purpose | Encrypt the original value of a protected item, **only when reverse mapping is enabled** |
| Implementation | `encryptValue` / `decryptValue` in `src/vault/crypto.ts`, calling `crypto.subtle.encrypt` / `decrypt` |
| Key size | 256 bits, generated with `crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])` |
| IV / nonce | 12 bytes (96 bits), **fresh random per encryption** from `crypto.getRandomValues` |
| Tag | Not set explicitly, so the Web Crypto default applies (128 bits), appended to the ciphertext |
| Additional authenticated data | **None.** The entry's type and suffix are not bound to its ciphertext |
| Plaintext encoding | UTF-8 (`TextEncoder`) |
| Serialization | `{ ivB64, ciphertextB64 }`, both standard base64 (`btoa`/`atob`); stored as JSON-compatible strings |
| Key storage | IndexedDB in the extension's origin, as a non-extractable `CryptoKey` (see [key management](key-management.md)) |
| Key rotation | Not currently implemented |
| Error handling | `decryptValue` lets the browser's exception propagate; it throws on a wrong key or altered ciphertext. There is no partial output |
| Failure behavior | A failed lookup makes the background worker answer `{ error }`, so the content script's sanitize call rejects and the send is blocked (fail closed) |
| Tested | Round trip; fresh IV on repeat; wrong key rejected; tampered ciphertext rejected; Unicode. Not tested: known-answer vectors |

## HMAC-SHA-256 (token derivation)

| Property | Value |
|---|---|
| Standard | HMAC: RFC 2104 and FIPS 198-1. SHA-256: FIPS 180-4 |
| Purpose | Derive a deterministic, non-reversible placeholder suffix from a value |
| Implementation | `hmacHex`, `hmacTokenProvider` in `src/core/tokenizer/hmac.ts`, calling `crypto.subtle.sign("HMAC", …)` |
| Key size | 256 bits, generated with `crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"])` |
| Signed input | UTF-8 of `type + "\u0000" + normalizedValue`. The NUL separates the type from the value, so the same digits under two types produce unrelated output |
| Output | 32 bytes, hex-encoded (64 characters). The **token suffix is the first 8 hex characters (32 bits)**. The full 64 characters are stored as a fingerprint only when a vault entry is written |
| Key storage | As above |
| Key rotation | Not currently implemented. Changing the key would change every token |
| Error handling | Errors propagate; the worker reports `{ error }` and the send is blocked |
| Tested | Determinism, differs by value, by key and by type, 8-character lowercase hex output, non-extractable |

### Why truncated to 32 bits

The suffix is short so placeholders stay readable. The consequence is collisions: two different values of one type share a suffix with 50% probability after roughly 77,000 distinct values (measured median first collision: 47,067 over five trials; `pentest/token-collision.test.ts`). In the default mode a collision only means two placeholders look identical. When reverse mapping is enabled the vault detects the collision by comparing the full fingerprint and lengthens the suffix for the second value; see [vault and tokens](vault-and-tokens.md#collision-handling).

## Randomness

| Use | Source |
|---|---|
| AES-GCM IV | `crypto.getRandomValues(new Uint8Array(12))` |
| AES and HMAC key generation | The browser's `crypto.subtle.generateKey` |
| `randomTokenProvider` (4 random bytes as 8 hex characters) | `crypto.getRandomValues`. **Not used by the extension**; the vault uses the HMAC provider. It exists as the non-linkable alternative |

`Math.random` is not used anywhere in shipped source (checked by search).

NIST SP 800-38D limits the number of random-IV encryptions under one key to keep the chance of an IV repeat negligible (2^32 invocations). The vault writes one entry per distinct value and only when reverse mapping is on, so it is far below that; there is no counter enforcing it.

## Things that look like crypto but are not

| Item | What it is |
|---|---|
| Luhn check (`src/core/detector/checksum.ts`) | A check-digit test used to raise confidence that a number is a card number. Not security |
| Verhoeff check (same file) | A check-digit test for 12-digit Aadhaar-shaped numbers, used only as a small confidence bonus. Not security |
| Shannon entropy (`src/core/detector/entropy.ts`) | Bits per character of a candidate string; used to decide whether an unprefixed token looks like a secret (threshold 3.2, minimum length 20, and only with a nearby cue word) |
| SHA-256 | Appears only inside HMAC |
| gzip (`CompressionStream`, `DecompressionStream`) | Used to read and rewrite request bodies that the provider (Claude) compresses. Not encryption |

## Primitives not used

No asymmetric cryptography, no signatures, no key exchange, no password-based key derivation, no TLS handling of its own (the browser handles TLS), no hash of a raw value without a key.
