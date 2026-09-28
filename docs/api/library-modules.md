# Library modules

The functions modules call on each other. These are internal, not a versioned public API. Signatures are from the source; behavior is verified by the tests beside each module.

Related: [component architecture](../architecture/component-architecture.md), [detector reference](../reference/detector-reference.md), [vault and tokens](../cryptography/vault-and-tokens.md), [message protocol](message-protocol.md).

## Detector (`src/core/detector`)

```ts
detect(text: string): Detection[]

interface Detection {
  type: DataType;               // one of DATA_TYPES
  value: string;                // the exact substring of the ORIGINAL text
  start: number; end: number;   // offsets into the original text
  confidenceScore: number;      // 0..1
  confidenceLevel: "HIGH" | "MEDIUM" | "LOW";
  signals: ("pattern" | "context" | "checksum" | "entropy")[];
}
```

Input: any string (the extension caps a request at 1,000,000 characters before calling it). Output: non-overlapping detections sorted by position. Never throws on ordinary input. Does not detect text that is already one of CipherLayer's placeholders. Time is roughly linear in input length (measured, see [testing](../development/testing.md#performance-measurements)).

Supporting exports: `DATA_TYPES`, `CONFIDENCE_THRESHOLDS` (HIGH 0.8, MEDIUM 0.5), `normalizeWithMap` / `toOriginalSpan` / `normalizeForDetection`, `verhoeffIsValid`, `luhnIsValid`, `shannonEntropy`, `looksHighEntropy`, `computeScore`.

## Sanitizer (`src/core/sanitizer`)

```ts
sanitize(text: string, detections: Detection[], getSuffix: TokenSuffixProvider):
  Promise<{ sanitizedText: string; replacements: Replacement[] }>

interface Replacement { type; token: string; originalValue: string; start: number; end: number }
type TokenSuffixProvider = (type: DataType, normalizedValue: string, originalValue: string) => Promise<string>
```

`detections` must be non-overlapping and sorted (what `detect` returns); otherwise it throws before minting any token. Replaces each span with `<TYPE_suffix>` and changes nothing else. Identical values share one provider call. `replacements[].originalValue` is the raw value: it must stay in memory only and never be logged or sent.

## Tokenizer (`src/core/tokenizer`)

| Function | Purpose |
|---|---|
| `normalizeValue(type, value): string` | Canonical form used as the HMAC input |
| `hmacHex(key, type, normalizedValue): Promise<string>` | Full 64-hex HMAC-SHA-256 |
| `hmacTokenProvider(key): TokenSuffixProvider` | First `TOKEN_SUFFIX_LENGTH` (8) hex characters |
| `importHmacKey(bytes): Promise<CryptoKey>` | Non-extractable HMAC key from raw bytes (used by tests and the pentest harness; the extension generates its key instead) |
| `randomTokenProvider(): TokenSuffixProvider` | Random 8-hex suffix; not used by the extension |

## Vault (`src/vault`)

| Function | Purpose |
|---|---|
| `getOrCreateToken(type, normalizedValue, originalValue): Promise<string>` | The token suffix. Stateless by default; stores an encrypted entry only if `reverseMappingEnabled`. May throw `VaultFullError` |
| `reverseLookup(type, suffix): Promise<string \| null>` | Decrypts an entry; `null` unless `reverseMappingEnabled` |
| `getSettings()` / `updateSettings(patch)` | Read and write `{ reverseMappingEnabled }` |
| `getOrCreateAesKey()` / `getOrCreateHmacKey()` | The two keys. **Background worker only** |
| `encryptValue(key, plaintext)` / `decryptValue(key, encrypted)` | AES-256-GCM |
| `getEntry(type, suffix)` / `putEntry(type, suffix, entry)` | Raw `chrome.storage.local` access |

## Interceptor pipeline (`src/content`)

| Function | File | Purpose |
|---|---|---|
| `protectBody(adapter, path, body, deps)` | `protectBody.ts` | The fail-closed pipeline. Returns the rewritten body or `null` ("send the original"). **Never rejects**: an unexpected error becomes a block |
| `readBody(raw)` / `readBodyInit(raw)` | `protectBody.ts` | `absent` / `unreadable` / `readable` |
| `encodeBody(original, text)` | `protectBody.ts` | Re-encode in the original form (string, bytes, Blob, gzip) |
| `createMainBridge(portPromise, options)` | `mainBridge.ts` | `requestSanitize(texts)`, `blockedUntilOverride(reason)` |
| `serveIsolated(port, handlers)` | `isolatedServer.ts` | Serve the private port |
| `installXhrInterceptor(proto, hooks, baseUrl)` | `xhrIntercept.ts` | Patch `open`/`send`/`abort` |
| `connectFromMain(win)` / `connectFromIsolated(win)` | `shared/secureChannel.ts` | The handshake |
| `parseMainToIsolated` / `parseIsolatedToMain` | `shared/protocol.ts` | Message validators |
| `finalScanFindsResidualSecret(texts)` | `finalScan.ts` | True if a HIGH-confidence value remains |
| `buildMasker(pairs)` | `maskText.ts` | Text → placeholder replacement for the on-screen message |

## Background (`src/background`)

`isTrustedSender(sender, runtimeId, isSupportedHost)`, `validateMessage(message)`, `addDetections(stored, add, now)`, `statsForToday(stored, now)`, `totalProtected(stats)`.
