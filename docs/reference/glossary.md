# Glossary

Terms as used in this documentation and in the code. Where a term has a specific meaning in CipherLayer, that meaning is given.

Related: [architecture overview](../architecture/overview.md), [cryptographic overview](../cryptography/cryptographic-overview.md), [detector reference](detector-reference.md).

| Term | Meaning |
|---|---|
| **Aadhaar** | The 12-digit Indian national identity number. Detected type `AADHAAR`; checked with the Verhoeff algorithm when it has 12 digits (a failed check does not stop protection) |
| **Adapter** | A per-provider module (`src/browser/adapters/`) that says which requests carry the prompt and how to read and rewrite the text inside them. One each for ChatGPT, Claude and Gemini. See the [adapter interface](../api/adapter-interface.md) |
| **AES-256-GCM** | The authenticated encryption used for stored originals (only when reverse mapping is enabled). 256-bit key, 12-byte random IV, default 128-bit tag |
| **Background service worker** | The extension's worker (`src/background/index.ts`). The only place the two keys are used. It can be stopped and restarted by Chrome at any time |
| **Blocked send / banner** | When a request to a protected endpoint cannot be sanitized safely, CipherLayer refuses to send it and shows a banner with the reason. Reasons: `schema-mismatch`, `sanitize-failed`, `sanitize-timeout`, `final-scan-failed`, `unreadable-body`, `input-too-large`. See [data flow](../architecture/data-flow.md#blocked-sends) |
| **Build stamp** | `MMDD-HHMM` (local time) compiled into each build and printed in the console; how you tell which build a tab is running |
| **Confidence level** | HIGH, MEDIUM or LOW, from the detection score. See [detector reference](detector-reference.md) |
| **Content script** | Extension code injected into a web page. CipherLayer has two: a MAIN-world one and an ISOLATED-world one |
| **Context window / cue** | A cue is a word or phrase (for example `account number`, `my name is`) that says what a nearby value is. The context window is the 30 characters either side of a match searched for cues |
| **Detection** | One recognized span of text: type, value, offsets, score, level, signals |
| **Detector** | `detect(text)` in `src/core/detector/`. Finds sensitive-looking spans; never checks whether a value is real |
| **Entropy fallback** | A detector rule that treats a long, random-looking token as an API key when an API-key cue is nearby |
| **Fail closed** | If protection cannot be confirmed, the send is blocked rather than sent unprotected |
| **Final scan** | A second detection pass over the already-sanitized text; if a HIGH detection remains the send is blocked (`final-scan-failed`) |
| **Fingerprint (`fp`)** | The full 64-hex-character HMAC of a value, stored in a vault entry (reverse mapping only) to tell two values with the same short suffix apart |
| **Fixture / story** | Made-up test text with known fake values (`src/core/sanitizer/story.fixture.ts`): a 13-value story and a 27-value, 14-type "full story". Used in tests and in live checks. Contains no real data |
| **Handshake** | The one-time exchange at page start in which the two content scripts agree a private `MessageChannel` port ([trust boundaries](../architecture/trust-boundaries.md)) |
| **HMAC** | Keyed hash. Here HMAC-SHA-256 over `type`, a NUL character, then the normalized value; the first 8 hex characters become the placeholder suffix |
| **Homoglyph** | A character that looks like another (Cyrillic `Е` for Latin `E`). Folded to Latin before matching |
| **ISOLATED world / extension world** | The content-script JavaScript context that has `chrome.*` access and is separate from the page's own scripts. Runs the detector and sanitizer and draws the interface. These pages call its script the **extension-world script** (`isolated-world.ts`) |
| **MAIN world / page world** | The page's own JavaScript context. CipherLayer's **page-world script** (`main-world.ts`) patches `fetch` and `XMLHttpRequest` here, and can be seen by page scripts |
| **Background worker** | Short for the background service worker; the two names are used interchangeably |
| **Manifest V3 (MV3)** | Chrome's current extension platform. The service worker replaces a persistent background page |
| **Non-extractable key** | A Web Crypto key whose bytes cannot be exported by script. It can still be *used* by whoever can run code in the same context, and the bytes sit in the browser profile on disk ([key and data at rest](../security/security-limitations.md#key-and-data-at-rest)) |
| **PAN** | Permanent Account Number (Indian tax id): five letters, four digits, one letter |
| **Placeholder / token** | What replaces a sensitive value: `<TYPE_xxxxxxxx>` with eight lowercase hex characters, for example `<PAN_1a2b3c4d>`. The same value under the same key always gives the same placeholder |
| **Private channel** | The `MessageChannel` between the two content scripts. Messages on it are validated for shape and size |
| **Protect / sanitize** | Replace each detection with its placeholder, leaving the rest of the text unchanged |
| **Reverse mapping** | Optional (default off, currently unreachable) storing of encrypted originals so a placeholder can be turned back into the value locally. See [vault and tokens](../cryptography/vault-and-tokens.md) |
| **Send unprotected** | The banner button that lets the user send the original request anyway. Works only for a real user click (`event.isTrusted`) |
| **Signal** | A piece of evidence for a detection: `pattern` (0.8), `context` (0.15), `checksum` (0.05), `entropy` (0.5) |
| **Suffix** | The eight hex characters after the type in a placeholder |
| **UPI ID** | Indian instant-payment address, `name@handle` |
| **Vault** | The `src/vault/` module: key storage, token derivation, optional encrypted storage. Stateless by default |
| **Verhoeff / Luhn** | Check-digit algorithms (Aadhaar / card numbers). Used as extra evidence, never required to protect |
| **Web-accessible resource** | An extension file that web pages may load. CipherLayer's build exposes five to the four sites, which is how a site can tell the extension is installed |
