# Security controls

Each control, what it stops, where it is implemented and how it is tested. "Live" means checked by hand in Chrome with made-up data.

Related: [security model](security-model.md), [threat model](threat-model.md), [security limitations](security-limitations.md), [assessment](pentest-report.md), [testing](../development/testing.md).

| ID | Control | Stops | Implementation | Verified by |
|---|---|---|---|---|
| C1 | Detection of 14 data types with normalization | Raw values in the request | `src/core/detector/` | Detector tests (238), story tests, live |
| C2 | Invisible-character and homoglyph folding with an exact offset map | Evasion by zero-width characters, look-alikes, native digits; leaves no fragment behind | `detector/normalize.ts` | `hardening.test.ts`, evasion matrix |
| C3 | Bounded, linear-time patterns; 1,000,000-character cap | Slow-input freezes | `detector/patterns.ts`, `index.ts`, `protocol.ts` | Timing regression tests, timing harness |
| C4 | Deterministic HMAC tokens with the type in the input | Reversal of a value from its placeholder without the key; cross-type linkage | `tokenizer/hmac.ts`, `normalizeValue.ts` | Tokenizer and vault tests |
| C5 | Placeholders are never re-detected | Re-sanitizing loops and blocking on our own output | `detector/index.ts` | `moreTypes.test.ts`, `fullStory.test.ts` |
| C6 | Final scan of sanitized text | A value the first pass missed on a second look | `content/finalScan.ts`, `protectBody.ts` | `finalScan.test.ts`, `protectBody.test.ts` |
| C7 | Fail closed with an explicit user override | Sending raw text after any failure | `content/protectBody.ts`, `mainBridge.ts` | `protectBody.test.ts`, `bridge.test.ts` |
| C8 | Unreadable prompt bodies are blocked | Silent bypass by a request format change | `protectBody.ts` (`readBody`), `main-world.ts`, adapters' `isPromptEndpoint` | `bodyHandling.test.ts`, `promptEndpoint.test.ts` |
| C9 | Malformed or short sanitizer answers are blocked | Leaving text raw on write-back | `protectBody.ts` | `bodyHandling.test.ts` |
| C10 | Lossless-round-trip check in the Gemini codec | Sending a subtly altered request | `adapters/gemini.ts` | `gemini.test.ts` |
| C11 | Private `MessageChannel` between the two scripts, validated messages, in-flight cap | Forged overrides and responses; use of the extension as an oracle | `shared/secureChannel.ts`, `protocol.ts`, `isolatedServer.ts` | `secureChannel.test.ts`, `bridge.test.ts`, `protocol.test.ts` |
| C12 | Prototype capture in the page-world bridge | Later page patches spying on or altering port traffic | `content/mainBridge.ts` | Code review only |
| C13 | Closed shadow root; `isTrusted` check on the override button | Page reading the toast or clicking Override | `content/ui/overlay.ts` | Live (`shadowRoot` null to page JS); the `isTrusted` check is code-reviewed |
| C14 | Sender and message validation in the background worker | Untrusted or malformed messages reaching the vault | `background/validate.ts`, `index.ts` | `background.test.ts` |
| C15 | Keys non-extractable and confined to the worker | Script access to key material | `vault/keys.ts` | `keys.test.ts` |
| C16 | Nothing stored by default | Sensitive data at rest | `vault/index.ts` | `vault/index.test.ts`, live |
| C17 | AES-256-GCM with a random IV per encryption (when reverse mapping is on) | Reading or silently altering stored originals without the key | `vault/crypto.ts` | `crypto.test.ts` |
| C18 | Fingerprint-based collision handling | Two values restoring each other | `vault/index.ts` | `vault/index.test.ts` |
| C19 | 8 MB write cap | Quota exhaustion making every send fail | `vault/index.ts` | `vault/index.test.ts` |
| C20 | Frame coverage (`all_frames`, `match_about_blank`) | Requests from a page-created frame skipping the interceptor | `manifest.config.ts`, `shared/hostname.ts` | Live (interceptor installed in a created frame), `promptEndpoint.test.ts` |
| C21 | No `externally_connectable` | Web pages and other extensions messaging the worker | `manifest.config.ts` | Manifest review |
| C22 | Minimal permissions: `storage` and four host patterns | Over-broad access | `manifest.config.ts` | Manifest review |
| C23 | No runtime dependencies; lockfile; audit | Supply-chain exposure at runtime | `package.json`, `package-lock.json` | `npm audit`: 0 |
| C24 | No `eval`, `innerHTML`, `document.write`, `Math.random` in shipped source | Injection classes; weak randomness | All of `src/` | Search |
| C25 | Text-only UI (`textContent`) | Script injection through UI strings | `content/ui/overlay.ts` | Code review |

## Controls that do not exist

Rate limiting per site beyond the in-flight cap, key rotation, integrity protection of the build (no signing, no reproducible build), automated dependency scanning, a policy engine with modes, per-conversation token salting, file and image inspection. See [security limitations](security-limitations.md) and [future work](../research/future-work.md).
