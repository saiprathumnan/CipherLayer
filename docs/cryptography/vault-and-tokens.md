# Tokens and the vault: construction and flows

How a value becomes a placeholder, and how an encrypted copy is stored and read back when reverse mapping is enabled. This covers the *construction*, *protocol* and *implementation* layers described in the [cryptographic overview](cryptographic-overview.md).

Related: [primitives](primitives.md), [key management](key-management.md), [data flow](../architecture/data-flow.md), [library modules](../api/library-modules.md#vault-srcvault), [configuration reference](../reference/configuration-reference.md#storage-keys).

## Placeholder format

```text
<TYPE_xxxxxxxx>        for example  <PAN_9a032a68>
```

`TYPE` is one of the 14 [data types](../reference/detector-reference.md); the suffix is 8 lowercase hex characters (a longer suffix appears only after a collision, see below). Older chats may contain 6-character suffixes from an earlier version.

## Turning a value into a token

Implementation: `src/core/sanitizer/index.ts`, `src/core/tokenizer/normalizeValue.ts`, `src/core/tokenizer/hmac.ts`, `src/vault/index.ts`.

1. `detect()` returns spans. `sanitize()` asks the token provider for a suffix for each.
2. **Normalize** the value per type so formatting differences give one token: PAN upper-cased and de-spaced; Aadhaar, bank account and card digits only; phone without `+91` or leading `0`; email lower-cased; name lower-cased with punctuation removed; API keys and passwords **byte-for-byte**. Invisible characters are removed, and look-alike letters and native digits folded, for the types where that is the same identifier (`normalizeValue.ts`).
3. **Deduplicate** within a request: identical (type, normalized value) share one lookup.
4. The content script asks the background worker (`cipherlayer/vault-get-or-create-token`), cached for 10 seconds (`vaultTokenProvider.ts`).
5. The worker computes `HMAC-SHA-256(key, type ‖ 0x00 ‖ normalized)` and returns the first 8 hex characters.
6. `sanitize()` substitutes `<TYPE_suffix>` for the original span and leaves everything else unchanged.

Properties: the same value maps to the same token for the life of the key (**including across conversations**, which lets a provider link chats that mention the same identifier); different values almost always differ; the token does not reveal the value without the key.

## Storage behavior

| Reverse mapping | What `getOrCreateToken` does |
|---|---|
| **Off (default)** | Returns the suffix. **Writes nothing.** No original, no ciphertext, no fingerprint, no record |
| On | Also stores an AES-256-GCM encrypted copy of the original under `vault:TYPE_suffix` in `chrome.storage.local`, if none exists for that suffix |

Reverse mapping is the setting `reverseMappingEnabled` (`src/vault/settings.ts`, key `cipherlayer-settings`). **Nothing in the extension changes it and nothing sends the lookup message**, so today it can only be exercised from tests or the browser console. Values protected while it was off cannot be restored later.

## Encryption flow (reverse mapping on)

```mermaid
sequenceDiagram
  participant W as Background worker
  participant K as IndexedDB (keys)
  participant S as chrome.storage.local
  W->>K: get or create AES key and HMAC key
  W->>W: fingerprint = HMAC(type, normalized), full 64 hex
  loop suffix lengths 8, 12, 16, 24, 64
    W->>S: get vault:TYPE_suffix
    alt no entry
      W->>W: check size cap (8 MB)
      W->>W: IV = 12 random bytes, ciphertext = AES-GCM(original)
      W->>S: put { version 2, type, createdAt, fp, ivB64, ciphertextB64 }
      W-->>W: return this suffix
    else entry with the same fingerprint (or a version-1 entry with none)
      W-->>W: return this suffix
    else a different value owns this suffix
      W->>W: try the next, longer suffix
    end
  end
```

### Collision handling

If a stored entry has a different fingerprint, another value already holds that short suffix, so the next length (12, 16, 24, then all 64 characters) is tried. This is deterministic given the vault's state. It guarantees that two different values never restore to each other's original. It is **stateful**: the same value may get a longer token than it would in default mode. Tested with a forced collision (`src/vault/index.test.ts`).

### Size cap

Before writing a new entry the vault calls `chrome.storage.local.getBytesInUse` and, past 8 MB (`VAULT_MAX_BYTES`), throws `VaultFullError`, so sanitizing fails closed instead of the storage quota filling. An already-stored value still returns its token when the vault is full.

## Decryption flow (reverse mapping on)

`reverseLookup(type, suffix)` (`src/vault/index.ts`): returns `null` unless `reverseMappingEnabled`; reads `vault:TYPE_suffix`; returns `null` if absent; otherwise `decryptValue` with the AES key. The setting check lives in this one function so there is exactly one place that can release a decrypted value. The background worker exposes it as `cipherlayer/vault-reverse-lookup`, but no code in the extension sends that message.

## Stored record format

```json
{
  "version": 2,
  "type": "PAN",
  "createdAt": "2026-09-24T12:00:00.000Z",
  "fp": "<64 hex characters: full HMAC of the value>",
  "ivB64": "<base64 of 12 bytes>",
  "ciphertextB64": "<base64 of ciphertext plus 16-byte tag>"
}
```

`type` and `createdAt` are plaintext. Version-1 entries (from an earlier build) have no `fp`; the vault treats a matching suffix as the same value.

## Failure behavior

Any error in this path (key access, storage, quota, decryption) reaches the content script as `{ error }`, becomes a rejected sanitize call, and blocks the send. See [key management](key-management.md#failure-cases) and [data flow](../architecture/data-flow.md#blocked-sends).

## Not evaluated

Timing behavior of the token derivation, and resistance of the token scheme to offline guessing by someone who has the HMAC key (see [considerations](cryptographic-considerations.md)).
