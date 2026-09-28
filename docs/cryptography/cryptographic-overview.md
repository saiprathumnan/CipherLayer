# Cryptographic overview

CipherLayer's cryptography is small. It uses the browser's built-in Web Crypto API, implements **no cryptographic algorithm of its own**, and has **not been independently reviewed**.

Related: [primitives](primitives.md), [key management](key-management.md), [vault and tokens](vault-and-tokens.md), [considerations](cryptographic-considerations.md), [threat model](../security/threat-model.md), [security limitations](../security/security-limitations.md).

## What cryptography is used for

| Purpose | Mechanism | When it runs |
|---|---|---|
| Turn a sensitive value into a stable placeholder without revealing it | HMAC-SHA-256 under a per-installation secret key, truncated to 8 hex characters | Every time a value is protected |
| Keep an optional encrypted copy of the original value so it could be restored locally | AES-256-GCM under a per-installation secret key | **Only if reverse mapping is enabled.** It is off by default and there is no user interface to enable it |

Nothing else in the extension is cryptographic. Hashing, checksums (Luhn, Verhoeff), entropy scoring and gzip appear elsewhere in the code but are **not** security mechanisms; see [primitives](primitives.md#things-that-look-like-crypto-but-are-not).

## Primitive, construction, protocol, implementation

| Layer | What it is here |
|---|---|
| **Primitive** | AES-256 in GCM mode; HMAC with SHA-256; the browser's cryptographically secure random number generator |
| **Construction** | *Token:* `HMAC-SHA-256(key, type ‖ 0x00 ‖ normalized value)`, first 8 hex characters. *Vault entry:* AES-256-GCM with a fresh random 96-bit IV per encryption, plus a plaintext fingerprint of the value (the full HMAC) for collision detection |
| **Protocol** | Content script asks the background worker for a token over `chrome.runtime` messaging; only the worker holds keys. There is no key exchange, no signature and no authentication between parties beyond the browser's own sender identity for extension messages |
| **Implementation** | `src/core/tokenizer/hmac.ts`, `src/vault/crypto.ts`, `src/vault/keys.ts`, `src/vault/index.ts`; browser `crypto.subtle` |

## Two modes

```mermaid
flowchart TD
  V["Detected value"] --> N["normalizeValue(type, value)"]
  N --> H["HMAC-SHA-256 with the per-install key"]
  H --> T["Token suffix: first 8 hex characters"]
  T --> Q{"Reverse mapping enabled?"}
  Q -- "No (default)" --> DONE["Return the token. Nothing is written."]
  Q -- "Yes" --> S["Look up vault:TYPE_suffix"]
  S --> E["Store AES-256-GCM(original), with fingerprint, if absent. Extend the suffix on collision."]
  E --> DONE2["Return the token"]
```

In the default mode the HMAC key is the only secret and no ciphertext exists. This is a deliberate reduction of sensitive data at rest; see [design rationale](../research/design-rationale.md).

## What is and is not claimed

- Claimed and tested: tokens are deterministic per installation; the same value in different formats gives the same token; the data type is part of the signed input; encrypted entries fail to decrypt under the wrong key or after tampering; a fresh IV is used for every encryption.
- **Not claimed:** resistance to an attacker who can read the browser profile (the keys are stored there), formal verification, side-channel resistance, or any property beyond what the browser's Web Crypto implementation provides. See [considerations](cryptographic-considerations.md).
- Not evaluated: the strength of the browser's Web Crypto implementation itself, timing side channels in the token derivation.

## Tests

`src/core/tokenizer/hmac.test.ts` (7), `src/vault/crypto.test.ts` (5), `src/vault/keys.test.ts` (5), `src/vault/index.test.ts` (15), `src/vault/concurrent.test.ts` (4), `pentest/token-collision.test.ts` (measurement, not part of `npm test`). There are **no known-answer test vectors** for AES-GCM or HMAC; the tests check round trips, freshness, rejection and persistence, and rely on the browser for algorithm correctness.
