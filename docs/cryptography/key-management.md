# Key management and lifecycle

Two keys exist. Both are created and used only in the background service worker. Sources: `src/vault/keys.ts`, `src/vault/index.ts`, `src/background/index.ts`.

Related: [overview](cryptographic-overview.md), [primitives](primitives.md), [vault and tokens](vault-and-tokens.md), [considerations](cryptographic-considerations.md), [key compromise in the limitations](../security/security-limitations.md#key-and-data-at-rest), [incident response](../operations/incident-response.md).

## The keys

| Key | Algorithm | Size | Usages | IndexedDB id | Needed for |
|---|---|---|---|---|---|
| HMAC token key | HMAC-SHA-256 | 256 bits | `sign` | `hmac-token-key` | Every token, in both modes |
| AES vault key | AES-GCM | 256 bits | `encrypt`, `decrypt` | `aes-gcm-vault-key` | Only when reverse mapping is enabled |

Storage location: IndexedDB database `cipherlayer-vault-keys` (version 1), object store `keys`, in the extension's own origin (`chrome-extension://<id>`). The page's own storage is separate and cannot reach it. Both are stored as `CryptoKey` objects with `extractable: false`.

## Lifecycle

| Stage | State |
|---|---|
| **Generation** | Lazily, on first need, by the browser (`crypto.subtle.generateKey`). The HMAC key is created when the first token is requested; the AES key only when the first vault entry is written. Random per installation; there is no seed, passphrase or derivation |
| **Initialization** | `getOrCreateKey` reads the store; if the key is missing it generates and writes it. An in-memory promise cache means concurrent first callers share one generation, so two different keys can never be created by a race (tested) |
| **Storage** | IndexedDB, as above. No additional wrapping or encryption by CipherLayer |
| **Access** | Background worker only. Content scripts never receive a key or key handle; they receive token suffixes. Enforced by architecture (`keys.ts` is imported only by the vault, the vault only by the worker) and by [message validation](../api/message-protocol.md#messages-to-the-background-worker) |
| **Usage** | `sign` for tokens, `encrypt`/`decrypt` for vault entries |
| **Rotation** | **Not currently implemented.** Replacing the HMAC key would change every future token; replacing the AES key would make existing entries undecryptable |
| **Expiration** | **Not currently implemented.** Keys never expire |
| **Revocation** | **Not currently implemented** as a feature |
| **Backup** | **Not currently implemented.** Non-extractable keys cannot be exported through Web Crypto, and no backup mechanism exists |
| **Recovery** | Not possible. If the IndexedDB record is lost, the old keys are gone (see failure cases) |
| **Destruction** | No in-app command. Removing the extension, or clearing its site data, deletes the IndexedDB database and `chrome.storage.local` |

## What "non-extractable" does and does not do

It prevents any script from reading the raw key bytes through Web Crypto. It does **not** hide the key from someone who can read the browser profile's files on disk, and it does not stop code running in the worker from *using* the key. The header comment in `src/vault/keys.ts` says the same. See [key and data at rest](../security/security-limitations.md#key-and-data-at-rest).

## Failure cases

| Situation | Effect |
|---|---|
| IndexedDB cannot be opened or written | `getOrCreateKey` rejects and clears its cache entry, so the next call retries. The worker answers `{ error }`; the send is blocked (`sanitize-failed`) |
| The key record is deleted (for example the user clears extension data) | A new key is generated on next use. **Tokens change** (new HMAC key), so the same value gets a different placeholder than before. Entries encrypted under the old AES key can no longer be decrypted; `decryptValue` throws |
| Service worker restarts | Keys are reloaded from IndexedDB; a test simulates this and shows signatures are identical |
| Profile copied to another machine | Not evaluated |

## Assumptions

- The browser's `crypto.subtle` and CSPRNG are sound.
- Only this extension can read its IndexedDB (browser origin isolation).
- The user's operating system account and browser profile are not accessible to an attacker. If they are, the keys are exposed; the mitigation in the design is that **no encrypted originals are stored by default**, so there is little for the keys to protect.
