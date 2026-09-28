# Configuration reference

Every setting, limit, key and build option that exists in the code. CipherLayer has **no user-facing configuration**: no options page, no environment variables, no config file and no command-line flags. Everything below is either a constant compiled into the extension or a build-tool setting. Values are read from the source; the file is named for each so you can check.

Related: [project structure](../development/project-structure.md), [key management](../cryptography/key-management.md), [message protocol](../api/message-protocol.md), [deployment](../operations/deployment.md).

## Parameters

Every parameter that can be set, read, or that changes behavior, in one table. "Required" means the extension cannot work without it being present. Nothing here is a secret; no secret exists.

| Parameter | Required | Default | Type | Purpose | Security impact |
|---|---|---|---|---|---|
| `reverseMappingEnabled` (in `chrome.storage.local` key `cipherlayer-settings`) | No | `false` (absent until written) | boolean | Whether encrypted originals are stored and can be decrypted locally. **Nothing sets it**; only tests or the browser console can | `true` writes an AES-GCM encrypted copy of every protected value to storage and makes `reverseLookup` return plaintext. Off means nothing sensitive is stored |
| `protectionMode` (`chrome.storage.local`) | No | `"balanced"`, written on install | string | Named in the design document. **Read by no code** | None (unused) |
| `detectionsToday` (`chrome.storage.local`) | No | Absent until the first protection | `{ date, counts }` | The popup's daily count | Reveals which types of data were protected and how many; never values |
| Detection thresholds (`CONFIDENCE_THRESHOLDS`, signal weights, `CONTEXT_WINDOW`) | Compile-time | HIGH 0.8, MEDIUM 0.5; weights .8/.15/.05/.5; 30 characters | number | How detections are scored | The level only affects the final scan (HIGH blocks); all levels are replaced. A wrong constant changes what is caught, and is not configurable at run time |
| `SANITIZE_TIMEOUT_MS` | Compile-time | 3000 | number (ms) | How long the page-world script waits for sanitizing before blocking | A shorter value blocks more sends; a send is never released by timeout |
| `LIMITS.MAX_TEXTS`, `LIMITS.MAX_TOTAL_CHARS` | Compile-time | 256; 1 000 000 | number | Largest request that will be scanned | Larger requests are blocked, not scanned |
| `MAX_IN_FLIGHT` | Compile-time | 16 | number | Concurrent sanitize requests served | Bounds use of the extension as a tokenizing oracle by page-side flooding |
| `MAX_VALUE_CHARS`, `MAX_COUNT_PER_TYPE` | Compile-time | 10 000; 1000 | number | Bounds on messages the worker accepts | Stops malformed or oversized data reaching storage |
| `TOKEN_SUFFIX_LENGTH` | Compile-time | 8 (hex characters) | number | Length of the placeholder suffix | Shorter means more collisions (see [primitives](../cryptography/primitives.md)) |
| `VAULT_MAX_BYTES` | Compile-time | 8 MiB | number | Stops vault writes near the storage quota | Prevents a burst of new values from making every later send fail |
| `SUFFIX_CACHE_TTL_MS` | Compile-time | 10 000 | number (ms) | How long a token lookup is reused in the page's tab | Keeps normalized secret values in memory for at most this long |
| `OBSERVE_MS` | Compile-time | 15 000 | number (ms) | How long the on-screen message is watched for rewriting | Cosmetic only |
| `host_permissions` / content-script `matches` | Build-time | The four hosts below | match patterns | Where the extension runs | Adding a host widens where the interceptor and the permission apply |
| `use_dynamic_url` (in `web_accessible_resources`) | Build-time | `false` | boolean | Per-session address for the exposed files | `true` would reduce site detection but breaks the build tool's loader |
| `__CL_BUILD__` | Build-time | `MMDD-HHMM` stamp; `"test"` under Vitest; `"pentest"` in the harness | string | Identifies a build in the console and on banners | None |
| Dev server port | Optional | 5173 (`strictPort`, HMR 5173) | number | `npm run dev` only | A development server; do not expose it to an untrusted network |
| Environment variables | None | | | None are read | |
| Feature flags | None | | | None exist | |
| Secrets | None | | | The two keys are generated inside the browser; there is no secret to supply | |

The compile-time rows are detailed in [Compile-time constants](#compile-time-constants).

## Extension manifest

`manifest.config.ts` (compiled to `dist/manifest.json` by the CRXJS Vite plugin).

| Field | Value |
|---|---|
| `manifest_version` | 3 |
| `name` / `short_name` | "CipherLayer — Privacy Firewall for AI Chats" / "CipherLayer" |
| `version` | Taken from `package.json` (`0.1.0`) |
| `permissions` | `storage` |
| `host_permissions` | `https://chatgpt.com/*`, `https://chat.openai.com/*`, `https://claude.ai/*`, `https://gemini.google.com/*` |
| `background` | Service worker `src/background/index.ts`, `type: module` |
| `action.default_popup` | `src/popup/index.html` |
| Content script 1 | `src/content/isolated-world.ts`, world `ISOLATED`, `run_at: document_start`, `all_frames: true`, `match_about_blank: true` |
| Content script 2 | `src/content/main-world.ts`, world `MAIN`, `run_at: document_start`, `all_frames: true`, `match_about_blank: true` |

The build tool adds a `web_accessible_resources` entry (in the current `dist/manifest.json`: five chunk files under `assets/`, visible to the four host patterns, `use_dynamic_url: false`) because the content-script loaders import their chunks dynamically. The service worker is also replaced by a `service-worker-loader.js`. This is what lets the four sites detect the extension ([security limitations](../security/security-limitations.md#a-site-can-tell-cipherlayer-is-installed)). It is generated at build time; it is not in `manifest.config.ts`, and the hashed file names change on every build.

Adding another site requires a new adapter and a host entry in both places ([adding a provider](../development/development-workflow.md#adding-a-provider)).

## Storage keys

Everything CipherLayer persists. With default settings this is one counter and one unused setting.

| Store | Key | Written by | Shape | Notes |
|---|---|---|---|---|
| `chrome.storage.local` | `detectionsToday` | Background worker (`background/stats.ts`) | `{ date: "YYYY-MM-DD", counts: { <DataType>: number } }` | Local calendar date. Counts per data type, never values. Anything of another shape, or from an earlier day, is treated as an empty day |
| `chrome.storage.local` | `protectionMode` | Background worker on install (`background/index.ts`) | `"balanced"` | Written if absent. **No code reads it.** The design document describes modes; none are implemented |
| `chrome.storage.local` | `cipherlayer-settings` | `vault/settings.ts` | `{ reverseMappingEnabled: boolean }` | Absent until written; the default is `false`. **Nothing writes it**: no interface or caller calls `updateSettings` |
| `chrome.storage.local` | `vault:<TYPE>_<suffix>` | `vault/store.ts` | Encrypted entry, version 2 (with `fp`) | Written **only** if `reverseMappingEnabled` is `true`, which cannot currently happen. With default settings there are none |
| IndexedDB `cipherlayer-vault-keys` (version 1), object store `keys` | `aes-gcm-vault-key` | `vault/keys.ts` | Non-extractable AES-256-GCM `CryptoKey` | Created on first token request; never leaves the service worker's origin |
| IndexedDB, same store | `hmac-token-key` | `vault/keys.ts` | Non-extractable HMAC-SHA-256 `CryptoKey` | Created on first token request. Always exists after first use |

Details: [key management](../cryptography/key-management.md), [vault and tokens](../cryptography/vault-and-tokens.md).

## Compile-time constants

None can be changed at run time.

### Detection (`src/core/detector/`)

| Constant | Value | File | Meaning |
|---|---|---|---|
| `CONTEXT_WINDOW` | 30 | `patterns.ts` | Characters either side of a match searched for cue words |
| Signal weights | pattern 0.8, context 0.15, checksum 0.05, entropy 0.5 | `confidence.ts` | Summed, capped at 1 |
| `CONFIDENCE_THRESHOLDS` | HIGH ≥ 0.8, MEDIUM ≥ 0.5, otherwise LOW | `types.ts` | Levels reported on each detection. **All levels are replaced**; the only use of the level is the final scan, which blocks a send if a HIGH detection remains after replacement |
| `HIGH_ENTROPY_MIN_LENGTH` | 20 characters | `entropy.ts` | Generic-secret fallback |
| `HIGH_ENTROPY_BITS_PER_CHAR` | 3.2 | `entropy.ts` | Shannon entropy floor for the fallback |
| Generic secret token | `[A-Za-z0-9_-]{20,}` | `detector/index.ts` | Candidate for the fallback; also needs an API-key cue nearby |
| Placeholder shape | `<TYPE_` + 8–64 lowercase hex + `>` | `detector/index.ts`, `patterns.ts` | Never re-detected |

### Tokens and vault (`src/core/tokenizer/`, `src/vault/`)

| Constant | Value | File |
|---|---|---|
| `TOKEN_SUFFIX_LENGTH` | 8 hex characters (32 bits) | `tokenizer/hmac.ts` |
| Suffix lengths tried on collision (reverse mapping only) | 8, 12, 16, 24, 64 | `vault/index.ts` |
| `IV_BYTES` | 12 | `vault/crypto.ts` |
| `VAULT_MAX_BYTES` | 8 MiB of `chrome.storage.local` use, after which new entries fail | `vault/index.ts` |
| `SUFFIX_CACHE_TTL_MS` | 10 000 ms | `content/vaultTokenProvider.ts` |

### Message limits (`src/content/shared/protocol.ts`, `src/background/validate.ts`, `src/content/isolatedServer.ts`)

| Constant | Value | Meaning |
|---|---|---|
| `SANITIZE_TIMEOUT_MS` | 3000 | The page-world script waits this long for the sanitized text, then blocks the send (`sanitize-timeout`) |
| `LIMITS.MAX_TEXTS` | 256 | Strings per request |
| `LIMITS.MAX_TOTAL_CHARS` | 1 000 000 | Characters per request; above it the send is blocked (`input-too-large`) |
| Response size cap | 2 × `MAX_TOTAL_CHARS` = 2 000 000 | Characters across a sanitized answer; twice the request cap because a placeholder can be longer than the value it replaces (`parseIsolatedToMain`) |
| `LIMITS.MAX_ID_CHARS` | 64 | Request id length; ids match `/^[A-Za-z0-9._-]{1,64}$/` |
| `LIMITS.MAX_ERROR_MESSAGE_CHARS` | 200 | Diagnostic message length |
| `MAX_IN_FLIGHT` | 16 | Concurrent sanitize requests the isolated world will serve |
| `MAX_VALUE_CHARS` | 10 000 | Longest value the background worker accepts for tokenizing |
| `MAX_COUNT_PER_TYPE` | 1000 | Largest per-type count accepted in a stats message |

### Interface (`src/content/`)

| Constant | Value | File |
|---|---|---|
| `OBSERVE_MS` | 15 000 ms: how long the page is watched to rewrite the sent message | `ui/maskSent.ts` |
| `MIN_ORIGINAL_LENGTH` | 3: shortest value the on-screen rewrite will replace | `maskText.ts` |
| Channel message types | `cipherlayer/handshake`, `cipherlayer/notice` | `shared/secureChannel.ts` |

### Provider adapters (`src/browser/adapters/`)

| Provider | Host | Prompt request matched |
|---|---|---|
| ChatGPT | `chatgpt.com`, `chat.openai.com` | `POST` to path `^/backend-api/(?:f/)?conversation$` |
| Claude | `claude.ai` | `POST` to `/api/organizations/<id>/chat_conversations/<id>/completion` (field `prompt`) **and** `.../title` (field `message_content`, which carries the first message when a conversation title is generated) |
| Gemini | `gemini.google.com` | `POST` to `[/u/<n>]/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate`, form field `f.req` |

## Build and tooling configuration

| File | What it sets |
|---|---|
| `package.json` | Name `cipherlayer`, version `0.1.0`, `private: true`, `type: module`; scripts `dev`, `build`, `typecheck`, `test`, `test:watch`, `pentest`; the seven development dependencies ([dependency reference](dependency-reference.md)) |
| `vite.config.ts` | CRXJS plugin; aliases `@core`, `@vault`, `@browser`; `__CL_BUILD__` build stamp `MMDD-HHMM` (local time); `outDir: dist`, `emptyOutDir: true`; extra entry for the popup; dev server port 5173, `strictPort`, HMR port 5173 |
| `tsconfig.json` | Target ES2022; module ESNext; bundler resolution; `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `isolatedModules`; types `chrome`, `vite/client`, `node`; the same three path aliases; includes `src` and `vite.config.ts` |
| `vitest.config.ts` | Node environment; runs `src/**/*.test.ts`; `__CL_BUILD__` set to `"test"` |
| `pentest/vitest.config.ts` | Node environment; runs `pentest/**/*.test.ts`; 120 s test timeout; run with `npm run pentest`, never part of `npm test` |

`.gitignore` excludes `node_modules/`, `dist/`, `.vite/`, `*.tsbuildinfo`, secret-like files (`.env*`, `*.pem`, `*.crx`, `*.key`), logs, `coverage/`, `*.local`, and editor and OS files.

## Environment variables

None are read by the extension or by the build scripts. `NODE_ENV` is set by the build tools themselves.

## Feature flags

None.

## Not implemented (described in the design document)

Protection modes, per-site settings, an allow/deny list, custom detectors, a settings page, a first-run flow and an audit log are described in [`CipherLayer.md`](../../CipherLayer.md). None exists in the code. See [future work](../research/future-work.md).
