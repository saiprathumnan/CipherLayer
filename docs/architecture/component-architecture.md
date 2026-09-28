# Component architecture

Every source module, what it is responsible for, what it depends on, and what it exposes. Paths are relative to the repository root. Tests sit beside each module as `*.test.ts`.

Related: [overview](overview.md), [data flow](data-flow.md), [project structure](../development/project-structure.md), [library modules API](../api/library-modules.md).

## Dependency direction

```mermaid
flowchart TD
  MAIN["content/main-world.ts"] --> ADAPT["browser/adapters"]
  MAIN --> PROT["content/protectBody.ts"]
  MAIN --> XHR["content/xhrIntercept.ts"]
  MAIN --> MB["content/mainBridge.ts"]
  MAIN --> FS["content/finalScan.ts"]
  ISO["content/isolated-world.ts"] --> IS["content/isolatedServer.ts"]
  ISO --> CORE["core/detector + core/sanitizer"]
  ISO --> VTP["content/vaultTokenProvider.ts"]
  ISO --> UI["content/ui/overlay.ts + maskSent.ts"]
  MB --> SC["content/shared/secureChannel.ts + protocol.ts"]
  IS --> SC
  FS --> CORE
  PROT --> ADAPT
  BG["background/index.ts"] --> VAULT["vault/"]
  BG --> ADAPT
  VAULT --> TOK["core/tokenizer"]
  VTP -. "chrome.runtime message" .-> BG
```

Rules that hold in the code:

- `src/core/` imports nothing from the browser, the vault or the content scripts. It is pure and runs in Node in tests.
- The page-world script (`main-world.ts`) **never imports the vault, `chrome.storage` or `chrome.runtime`**. It does bundle the detector (for the final scan), which has no browser dependency.
- The vault is imported only by the background worker.
- Path aliases (`tsconfig.json`, `vite.config.ts`, `vitest.config.ts`): `@core` = `src/core`, `@vault` = `src/vault`, `@browser` = `src/browser`.

## Core library (`src/core/`)

| Module | Responsibility | Exposes |
|---|---|---|
| `detector/index.ts` | Finds sensitive spans in text; resolves overlaps; never re-detects our own placeholders | `detect(text): Detection[]` |
| `detector/patterns.ts` | The pattern table: regexes, context keywords, gating rules | `PATTERNS`, `CONTEXT_WINDOW` |
| `detector/normalize.ts` | Folds look-alike text (invisible characters, homoglyphs, native digits) and keeps an offset map back to the original | `normalizeWithMap`, `toOriginalSpan`, `normalizeForDetection` |
| `detector/checksum.ts` | Verhoeff and Luhn check digits (confidence signals only) | `verhoeffIsValid`, `luhnIsValid`, `generateVerhoeffCheckDigit` |
| `detector/entropy.ts` | Shannon entropy, for generic secret detection | `shannonEntropy`, `looksHighEntropy` |
| `detector/confidence.ts` | Combines signals into a score | `computeScore` |
| `detector/types.ts` | Data types, confidence thresholds | `DATA_TYPES`, `DataType`, `Detection`, `CONFIDENCE_THRESHOLDS` |
| `sanitizer/index.ts` | Replaces detected spans with `<TYPE_suffix>` tokens | `sanitize(text, detections, getSuffix)` |
| `tokenizer/hmac.ts` | HMAC-SHA-256 token derivation | `hmacHex`, `hmacTokenProvider`, `importHmacKey`, `TOKEN_SUFFIX_LENGTH` |
| `tokenizer/random.ts` | Random token provider (not used by the extension) | `randomTokenProvider` |
| `tokenizer/normalizeValue.ts` | Canonical form of a value per type, so formatting differences give the same token | `normalizeValue(type, value)` |
| `tokenizer/types.ts` | Token provider signature | `TokenSuffixProvider` |

## Vault (`src/vault/`)

| Module | Responsibility | Exposes |
|---|---|---|
| `keys.ts` | Generates and loads the two non-extractable keys from IndexedDB; must only run in the background worker | `getOrCreateAesKey`, `getOrCreateHmacKey` |
| `crypto.ts` | AES-256-GCM encrypt/decrypt with a fresh random IV each time | `encryptValue`, `decryptValue`, `EncryptedValue` |
| `store.ts` | Reads and writes `vault:TYPE_suffix` records in `chrome.storage.local` | `getEntry`, `putEntry`, `VaultEntry` |
| `settings.ts` | The one user setting, `reverseMappingEnabled` (default false) | `getSettings`, `updateSettings` |
| `index.ts` | Token minting (stateless by default), collision handling, size cap, reverse lookup | `getOrCreateToken`, `reverseLookup`, `VAULT_MAX_BYTES`, `VaultFullError` |

## Provider adapters (`src/browser/adapters/`)

| Module | Responsibility |
|---|---|
| `types.ts` | The `ProviderAdapter` and `BodyCodec` interfaces, the JSON codec, `writeBackTexts`, `isPromptRequest` |
| `chatgpt.ts`, `claude.ts`, `gemini.ts` | One adapter per site: which requests carry prompts, where the user text sits in the body |
| `index.ts` | Adapter registry, `getAdapterForHostname` |

See [adapter interface](../api/adapter-interface.md).

## Content scripts (`src/content/`)

| Module | Runs in | Responsibility |
|---|---|---|
| `main-world.ts` | Page world | Entry point. Picks the adapter for the site, patches `fetch` and `XMLHttpRequest`, connects to the private channel |
| `protectBody.ts` | Page world | The shared fail-closed pipeline: decode → extract → size check → sanitize → validate answer → final scan → write back. Also body reading (`readBody`) and re-encoding (`encodeBody`) |
| `xhrIntercept.ts` | Page world | Defers `XMLHttpRequest.send` for prompt requests until sanitizing finishes; refuses synchronous XHR to a protected endpoint |
| `mainBridge.ts` | Page world | Turns "sanitize this" and "ask the user" into promises over the private port; captures the built-ins it depends on before page scripts can change them |
| `gzip.ts` | Page world | Detects and (de)compresses gzip bodies (Claude sends gzip) |
| `finalScan.ts` | Page world | Re-runs detection on the sanitized text; true if a HIGH-confidence value remains |
| `isolated-world.ts` | Extension world | Entry point. Runs detection and sanitizing, shows the toast and banner, sends the daily counter update, masks the on-screen message |
| `isolatedServer.ts` | Extension world | Validates and answers messages on the private port; caps requests in flight at 16 |
| `vaultTokenProvider.ts` | Extension world | Asks the background worker for each token; caches results for 10 s |
| `maskText.ts`, `ui/maskSent.ts` | Extension world | Replace the user's raw values with their placeholders in the sent message bubble |
| `ui/overlay.ts` | Extension world | Toast and blocked banner in a **closed** shadow root |
| `shared/protocol.ts` | Both | Message types, validators, limits |
| `shared/secureChannel.ts` | Both | The handshake that creates the private channel |
| `shared/hostname.ts` | Both | Site hostname, also correct inside `about:blank` frames |

## Background worker (`src/background/`)

| Module | Responsibility |
|---|---|
| `index.ts` | Registers the message listener; checks sender, then message; calls the vault; queues counter writes |
| `validate.ts` | `isTrustedSender`, `validateMessage` and the size limits |
| `stats.ts` | Date-stamped daily counter logic |

## Popup (`src/popup/`)

`index.html`, `index.css`, `index.ts`. Shows a static line ("Active on ChatGPT, Claude and Gemini") and, if any values were protected today, the count. Reads `chrome.storage.local` only.

## Build and configuration files

`manifest.config.ts` (the extension manifest), `vite.config.ts`, `vitest.config.ts`, `tsconfig.json`, `package.json`, `package-lock.json`. See the [configuration reference](../reference/configuration-reference.md).

## Not part of the extension

`pentest/` (security test harness), `CipherLayer.md` (design narrative), `docs/`.
