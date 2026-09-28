# Design rationale

Why the implementation is built the way it is, **as recorded in the repository** (mostly source-code comments and the design document). Where the repository gives no reason, this page says so instead of supplying one. Nothing here is a claim that the choice is optimal, only that this is the recorded reason.

Related: [architecture overview](../architecture/overview.md), [trust boundaries](../architecture/trust-boundaries.md), [security model](../security/security-model.md), [original design overview](original-design-overview.md), [`CipherLayer.md`](../../CipherLayer.md).

## Major decisions

The nine decisions that shape the system, in the structure used for design records. **"Recorded"** means the repository says so (source comment, assessment, or design document). **"Analysis"** is a consequence worked out while documenting; it is *not* something the developers wrote down and should not be read as their intent. Where the repository is silent the field says so.

### D1. Intercept the network request in the page's own JavaScript world

- **Problem:** catch exactly what will be sent, on sites whose text box is controlled by a front-end framework.
- **Options considered:** rewrite the visible text box (recorded as rejected: the framework re-renders it); read requests from an isolated-world copy of `fetch` (recorded as insufficient: the app's real calls are not visible there). No others recorded.
- **Selected:** patch `window.fetch` and `XMLHttpRequest` in the page world (`main-world.ts`), with per-site adapters.
- **Reason (recorded):** the request body is the ground truth of what is about to be sent. Gemini uses XHR, so `fetch` alone would leave it unprotected.
- **Trade-offs (analysis):** the interceptor needs each site's request format and breaks silently when a site moves its prompt to a new path; it runs in a world that page scripts can inspect.
- **Security implications (analysis):** a hostile page shares the world and can read the text box (F-15, accepted); the patches are detectable (F-12, open); everything not intercepted is unprotected (F-17, open).
- **Performance implications:** only requests an adapter claims are touched; all others are forwarded on the same tick (recorded, `xhrIntercept.ts`). End-to-end latency was not measured.
- **Maintainability implications (analysis):** site knowledge is confined to `src/browser/adapters/`, which limits the blast radius of a site change but makes each change a manual re-verification.

### D2. Two content scripts, with keys held only by the background worker

- **Problem:** the page world can patch requests but shares its storage with the page; the extension world has `chrome.*` and storage the page cannot reach.
- **Options considered:** *Rationale not documented in the current repository* beyond the comment that keeping vault access out of the page-world file "is a security boundary, not a style choice".
- **Selected:** the page-world script imports no `chrome.*`, storage or vault code; detection and sanitizing run in the extension world; only the worker creates and uses keys.
- **Reason (recorded):** a content script's IndexedDB belongs to the page's origin; only `chrome-extension://` contexts get storage the page cannot read.
- **Trade-offs (analysis):** each distinct value costs a message round trip to the worker; three contexts to reason about.
- **Security implications (analysis):** key material never crosses to a context page scripts can reach; raw text still does, because it starts in the page.
- **Performance implications:** a 10-second in-tab cache and de-duplication of identical values reduce round trips (recorded); very large pastes with many distinct values can hit the 3 s timeout (F-18, open).
- **Maintainability implications (analysis):** the pure core (`src/core`) has no browser dependency, so it is tested in Node.

### D3. A private `MessageChannel` between the two scripts

- **Problem:** messages on `window` can be read and forged by any page script (the assessment's F-01: the earlier version used them).
- **Options considered:** `window` messages (replaced); the recorded alternative is the port handed over once by handshake.
- **Selected:** a handshake on `window`, then a transferred `MessagePort`; both sides stop listening on `window` once it is adopted; built-in `MessageEvent.data` and `MessagePort.postMessage` are captured at load.
- **Reason (recorded):** page scripts never receive the port, so they cannot send on it or read it.
- **Trade-offs (analysis):** a startup race remains; a small unauthenticated "channel down" notice still travels on `window`.
- **Security implications:** residual F-01 (a script that runs before the content scripts and listens at handshake time could take the port); the notice can only show a non-overridable banner (recorded).
- **Performance implications:** none recorded.
- **Maintainability implications:** the channel can be tested with Node's `MessageChannel` (recorded in `isolatedServer.ts`).

### D4. Fail closed, with an explicit user override

- **Problem:** when sanitizing errors, times out, or a body cannot be read, sending anyway would silently expose raw text.
- **Options considered:** the design document allows "fail-open for lower-risk data, configurable" (§32); the implementation has no such option.
- **Selected:** block, show the reason, and release only on a real click on "Send unprotected".
- **Reason (recorded):** "never assume the first transformation succeeded" (design §31); no exception path may quietly become an unprotected send (`protectBody.ts`).
- **Trade-offs (analysis):** a broken extension or a site change blocks sending until the user overrides; habitual overriding removes the protection (recorded as a limitation).
- **Security implications:** see the failure list in the [security model](../security/security-model.md#properties-and-evidence) (P2).
- **Performance implications:** worst-case wait is the 3-second timeout; the override wait has no timeout, by design.
- **Maintainability implications:** one shared pipeline for all three providers (recorded).

### D5. Detect what *looks* sensitive; use cues for free text

- **Problem:** decide what to replace without knowing whether a value is real.
- **Options considered (recorded):** checking that a value is genuine (rejected: it cannot be known and guessing is a liability); an optional local model for contextual classification (design §34, not built); an entropy fallback for unprefixed keys (built, gated on a nearby cue).
- **Selected:** regular-expression patterns, context cues within 30 characters, checksum and entropy signals; names, addresses and passwords only from cues.
- **Reason (recorded):** "looks sensitive → protect it"; free text has no fixed shape, so this is "a deliberate precision/recall trade-off".
- **Trade-offs (analysis):** over-protection (for example `hello 1234 a` read as a PAN) and misses (bare names, encodings); see the [detector reference](../reference/detector-reference.md#known-limits).
- **Security implications:** a miss is a raw send (recorded in `entropy.ts`); accuracy on real messages is *Not yet evaluated*.
- **Performance implications (recorded):** bounded quantifiers, a window-limited context search and a coverage-array overlap check keep detection linear; a whole-text search had taken 27 s on a 494,000-character paste.
- **Maintainability implications (analysis):** the pattern table is data; adding a type needs a type name, patterns, a normalization case and tests ([development workflow](../development/development-workflow.md#adding-a-data-type)).

### D6. Deterministic keyed placeholders, 8 hex characters

- **Problem:** a placeholder must be stable (the same value, the same placeholder) yet reveal nothing about the value.
- **Options considered (recorded):** a plain hash (rejected: a low-entropy value such as a phone number is brute-forceable); random tokens (implemented as `randomTokenProvider`, unused); six-character suffixes (replaced: the assessment measured a collision at a median of 4,494 values).
- **Selected:** `HMAC-SHA-256(key, type ‖ 0x00 ‖ normalized value)`, first 8 hex characters.
- **Reason (recorded):** bare hashes are guessable; the type is included so the same digits under two types cannot be linked; 32 bits gives about 77,000 values for a 50% collision chance.
- **Trade-offs (analysis):** the same value gets the same placeholder in every conversation, so a provider can link chats (F-14, by design); 32 bits still collides eventually.
- **Security implications:** anyone holding the HMAC key can test guesses against a token; the key sits in the browser profile (F-07, not tested offline).
- **Performance implications:** one worker round trip per distinct value, cached for 10 s.
- **Maintainability implications:** the provider is a function (`TokenSuffixProvider`), so it can be swapped.

### D7. Store nothing by default

- **Problem:** keeping encrypted originals so placeholders could be restored puts sensitive data at rest.
- **Options considered:** always store (the earlier behavior, assessment F-08: stored though nothing read them); never store; store only if the user opts in (implemented, but no way to opt in).
- **Selected:** derive tokens statelessly; write an encrypted copy only when `reverseMappingEnabled` is true.
- **Reason (recorded):** nothing needs the original back unless the user opted in, so storing it "would only be sensitive data at rest for no benefit".
- **Trade-offs:** placeholders in a reply cannot be turned back into the value locally; the reverse-mapping code is unreachable.
- **Security implications:** with default settings a stolen profile yields no ciphertext; the HMAC key still exists.
- **Performance implications:** no storage I/O per token by default.
- **Maintainability implications (analysis):** an unused code path (encryption, collision handling, size cap) that is tested but not exercised by the product.

### D8. Non-extractable keys in IndexedDB, in the worker's origin

- **Problem:** hold two secrets without exposing their bytes to script.
- **Options considered:** the design document lists an OS keychain or a passphrase-derived key (§13); neither is implemented. *Rationale for choosing IndexedDB not documented in the current repository.*
- **Selected:** `crypto.subtle.generateKey(…, extractable: false)`, persisted as `CryptoKey` objects.
- **Reason (recorded):** page-origin storage is reachable by the page; only the extension origin is not. The code comment also states what non-extractable does **not** do: it does not hide the key from someone who can read the profile's files, and does not stop code in the worker from using it.
- **Trade-offs (analysis):** no key rotation, expiry, revocation or backup; clearing extension data changes every future placeholder.
- **Security implications:** see [key management](../cryptography/key-management.md) and [limitations](../security/security-limitations.md#key-and-data-at-rest).
- **Performance implications:** keys are cached in memory per worker lifetime after the first load.
- **Maintainability implications:** none recorded.

### D9. A fixed-address extension build (no per-session URLs)

- **Problem:** the four sites can probe for the extension's web-accessible files.
- **Options considered (recorded in the assessment):** `use_dynamic_url: true` was tried and reverted.
- **Selected:** fixed addresses, five files exposed.
- **Reason (recorded):** the per-session option breaks the build tool's content-script loader; neither script starts and prompts go out raw.
- **Trade-offs:** F-12 stays open.
- **Security implications:** a site can tell CipherLayer is installed; nothing about the data is revealed by that.
- **Performance and maintainability implications:** *not documented*; a single-file content script without web-accessible chunks is noted as an idea ([future work](future-work.md)).

## Recorded rationale by area

The detailed record the decisions above are drawn from, plus smaller decisions.

## Where and how requests are intercepted

| Decision | Recorded rationale | Source |
|---|---|---|
| Intercept the network request, not the text box | The chat sites' front-end frameworks own the text box, so editing it does not reliably survive their next render; the request body is the ground truth of what is about to be sent | `main-world.ts` header |
| Patch `fetch` and `XMLHttpRequest` in the page's own JavaScript world | Only there can the app's real calls be seen; a content script in the isolated world sees copies | `main-world.ts` header |
| Also patch `XMLHttpRequest` | Gemini sends prompts over XHR, so patching `fetch` alone would leave it completely unprotected | `xhrIntercept.ts` header |
| Defer the real XHR `send()` until sanitizing finishes | `send()` is synchronous but sanitizing is not; matching requests return at once and the real send is deferred; every other request goes straight through on the same tick | `xhrIntercept.ts` header |
| Keep XHR state in a `WeakMap`, not on the request object | The page can enumerate and replace properties on its own objects; CipherLayer must not leave marks on them | `xhrIntercept.ts` |
| Run in every frame, including `about:blank`, `srcdoc` and `blob:` | A fresh frame is a fresh JavaScript realm with an untouched `fetch`/`XMLHttpRequest`; without this a request made from one skips the interceptor | `manifest.config.ts` |
| Provider request shapes live in adapters, not the interceptor | The three sites use different shapes (ChatGPT nested parts, Claude flat strings on two endpoints, Gemini a form field wrapping JSON); it could not be guessed from one site to the next | `main-world.ts`, `claude.ts` |
| Intercept Claude's `/title` endpoint too | It carries the raw first message of every new conversation, so missing it leaks it however well `/completion` is protected | `claude.ts` |
| Reject a Gemini body that does not round-trip exactly | A number above 2^53 or an unusual escape would be altered by re-serializing; the request is then treated as unrecognized (fail closed) | `gemini.ts` |

## Trust boundaries and process layout

| Decision | Recorded rationale | Source |
|---|---|---|
| The page-world script imports no `chrome.*`, storage or vault code | Page-world scripts share the visited page's storage partition; only the isolated world and the background worker have one the page cannot read. "A security boundary, not a style choice" | `main-world.ts` |
| Keys and vault only in the background service worker | A content script's IndexedDB belongs to the *page's* origin; only `chrome-extension://` contexts get storage the page cannot reach | `keys.ts` |
| A private `MessageChannel` between the two content scripts, handed over once by handshake | Messages on `window` can be read and forged by page scripts. After the port is adopted both sides stop listening on `window`, so a forged handshake is ignored | `secureChannel.ts` |
| A separate, unauthenticated "channel down" notice over `window` | It carries no authority; the worst a page script can do by forging it is show an informational, non-overridable banner | `secureChannel.ts` |
| Closed shadow root for the banner and toast; the override button ignores untrusted clicks | A page script cannot read what the toasts say (which reveals the kinds of data typed) or press "Send unprotected" with `.click()` | `ui/overlay.ts` |
| Background worker checks the sender and the exact message shape and size | Every message is validated twice before it is acted on | `background/index.ts` |
| Stats writes are serialized | Counts are read-modify-write on one key, so two handled at once could overwrite each other | `background/index.ts` |

## Failing closed

| Decision | Recorded rationale | Source |
|---|---|---|
| A request that cannot be sanitized is blocked, not sent | "Never assume the first transformation succeeded"; one shared fail-closed flow for all three providers | `protectBody.ts`, `finalScan.ts`, [`CipherLayer.md`](../../CipherLayer.md) §31–32 |
| Fail immediately when the isolated world reports an error | Sitting out the whole 3-second timeout would be slower and give a less accurate message | `mainBridge.ts` |
| The final scan blocks only on HIGH findings | A MEDIUM or LOW hit there would mean an ordinary word or placeholder suffix matched a loose pattern; blocking on that would make the extension unusable rather than safer | `finalScan.ts` |
| A block that cannot be explained still stays blocked | If there is no way to ask the user (channel down), the send simply stays blocked | `mainBridge.ts` |

## Detection

| Decision | Recorded rationale | Source |
|---|---|---|
| Protect anything that *looks* sensitive; never test whether it is real | The system cannot know whether a value is real, and guessing is a liability; people test with made-up numbers | `patterns.ts`, `detector/index.ts`, [`CipherLayer.md`](../../CipherLayer.md) §7 |
| Normalize text (invisible characters, homoglyphs, native digits) and map offsets back | Copy-paste from PDFs and web pages inserts invisible characters that split an identifier; the reported value must be what was actually typed | `normalize.ts` |
| Ambiguous shapes need a cue word nearby | A bare 9–18-digit run is also an order number or timestamp; the rule gates on what the text *says* a value is | `patterns.ts` |
| Names, addresses and passwords are found from cues | Free text has no fixed shape; "a deliberate precision/recall trade-off" | `patterns.ts` |
| Entropy fallback for unprefixed keys, gated on a cue | An un-prefixed random string with no cue is too false-positive-prone (base64 blobs, hashes, IDs) | `detector/index.ts` |
| Bounded, linear patterns; window-limited context search; coverage-array overlap resolution | A 494 000-character paste took 27 s with whole-text context search and an unbounded e-mail local part took 4.5 s on 64 000 characters | `patterns.ts`, `detector/index.ts` |
| Placeholders are never re-detected | A placeholder already written must not be treated as a secret again | `detector/index.ts`, `patterns.ts` |
| Lowercase without changing string length | `toLowerCase()` can grow a string ("İ"), which would shift every offset | `detector/index.ts` |
| Detection over-protects rather than under-protects | "False positives … just mean an extra token, false negatives mean a real secret gets sent in the clear" | `entropy.ts` |

## Tokens, keys and storage

| Decision | Recorded rationale | Source |
|---|---|---|
| HMAC-SHA-256 with a secret key, not a plain hash | A plain hash of a low-entropy value (a 10-digit phone number) is brute-forceable | `tokenizer/hmac.ts` |
| The data type is part of the HMAC input, separated by NUL | The same digits under two types (a phone number that is also an account number) must not share a suffix and so cannot be linked by comparing tokens | `tokenizer/hmac.ts` |
| Eight hex characters, up from six | Six (24 bits) gave a 50% collision chance at about 4,800 values, which the assessment measured; eight gives about 77,000 | `tokenizer/hmac.ts`, [assessment](../security/pentest-report.md) |
| Stateless by default: store nothing unless reverse mapping is enabled | Nothing needs the original back unless the user opted in; storing it "would only be sensitive data at rest for no benefit" | `vault/index.ts` |
| Reverse mapping is off by default | "The safest default is to leave the response pseudonymized" | `vault/settings.ts`, [`CipherLayer.md`](../../CipherLayer.md) §22 |
| Non-extractable keys | Stops script export of the key bytes only; the code says not to rely on it against local disk access or a compromised extension context | `vault/keys.ts` |
| Stop writing at 8 MiB | `chrome.storage.local` allows about 10 MB; a runaway or hostile burst of new values must not fill it and make every later send fail | `vault/index.ts` |
| Longer suffixes on collision | A stored entry carries the full HMAC (`fp`); a different value with the same short suffix gets a longer one so two values can never restore each other | `vault/index.ts` |
| Daily counter stored as `{ date, counts }` | It used to be a running total that kept growing while the popup called it "today" | `background/stats.ts` |
| Fire all token requests at once and share identical values | Each is a round-trip to the worker; doing them one after another made latency grow with the message and the caller races a timeout | `sanitizer/index.ts` |

## Interface

| Decision | Recorded rationale | Source |
|---|---|---|
| Rewrite the on-screen message to show the placeholders | The page draws the sent message from what was typed, so without this the screen keeps showing raw values although only placeholders left the browser. Cosmetic only | `ui/maskSent.ts` |
| Skip anything editable when rewriting the screen | Rewriting an editable would fight the user's cursor and could change what they send next | `ui/maskSent.ts` |

## Build

| Decision | Recorded rationale |
|---|---|
| Vite with the CRXJS plugin, TypeScript strict, Vitest | *Rationale not documented in the current repository.* |
| No `use_dynamic_url` | Tried and reverted: it breaks the CRXJS content-script loader ([security limitations](../security/security-limitations.md#a-site-can-tell-cipherlayer-is-installed)) |
| Separate `pentest/` test configuration | The harness prints findings and runs deliberately slow adversarial inputs, so it must never be part of `npm test` (`pentest/vitest.config.ts`) |

## Decisions with no recorded rationale

- Choice of the four supported sites and of Chrome only (the design document lists Edge, which has not been evaluated).
- The set of 14 data types and the 59 UPI handles.
- The 30-character context window, the signal weights and the thresholds (the [design document](../../CipherLayer.md) §9 gives a worked example for the weights, not a reason).
- The 3-second sanitize timeout, the limit of 256 texts and 1,000,000 characters, and the 16-request concurrency cap.
- Placeholders shaped `<TYPE_xxxxxxxx>` rather than the design document's `<PAN_01>` style.

Add the reason here when it is known, and to the code comment that owns it.
