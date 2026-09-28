# Testing

What is tested, how to run it, what is not tested. All numbers were measured on 2026-09-24.

Related: [development workflow](development-workflow.md), [debugging](debugging.md), [security assessment](../security/pentest-report.md), [security controls](../security/security-controls.md).

## Running

```text
npm test                              # 528 tests in 37 files, about 3 seconds
npm run test:watch
npm run pentest                       # measurement harness, prints a report, about 15 seconds
npm run pentest -- detector-evasion   # one harness file
npm run typecheck
npm audit
```

The test runner is Vitest 4.1.11 in the `node` environment (`vitest.config.ts`). There is no browser in the unit tests; Chrome APIs are replaced by fakes: `fake-indexeddb` for IndexedDB, `src/vault/testUtils/fakeChromeStorage.ts` for `chrome.storage.local`, Node's `MessageChannel` for the private channel, and a small fake `XMLHttpRequest` prototype for the XHR interceptor.

Under Vitest 4, console output from passing tests is hidden by default; `npm run pentest` passes `--reporter=verbose` so its printed report shows.

## What is covered

| Area | Files (tests) | Covers |
|---|---|---|
| Detector | `core/detector/*.test.ts` (238 tests in 6 files) | Every data type: positives with exact values, negatives, casing, separators, native digits, homoglyphs, invisible characters, cue-based types, false-positive guards on ordinary prose, timing regressions, checksum and entropy functions |
| Sanitizer and stories | `core/sanitizer/*.test.ts` (32 in 3 files) | Token substitution; the 13-value `STORY` and the 27-value `FULL_STORY`: every value detected with the right type, no extras, no raw value left, ordinary text untouched, same token for the same value in different formats, placeholders not re-detected, idempotence |
| Tokenizer | `core/tokenizer/*.test.ts` (19 in 3 files) | HMAC determinism, per-value/per-key/per-type difference, 8-hex output, non-extractable key, per-type normalization |
| Vault | `vault/*.test.ts` (35 in 6 files) | AES-GCM round trip, fresh IV, wrong key, tampering, Unicode; key persistence and race-free creation; default mode writes nothing; encrypted entries contain no plaintext; collision handling; size cap; concurrent Claude-style requests; settings; store |
| Adapters | `browser/adapters/*.test.ts` (50 in 6 files) | Path matching, extraction, malformed bodies, prompt-endpoint narrowing, the Gemini codec including a real captured body and lossless-round-trip refusal |
| Interceptors | `content/protectBody.test.ts`, `bodyHandling.test.ts`, `xhrIntercept.test.ts`, `gzip.test.ts`, `finalScan.test.ts` | The fail-closed pipeline, unreadable bodies, malformed sanitizer answers, size cap, body re-encoding, deferred XHR, abort and re-open races, synchronous XHR refusal |
| Private channel | `content/shared/*.test.ts`, `content/bridge.test.ts` | Handshake in both load orders, forged later handshake, foreign sources, message validation and limits, request/response, timeouts, override handling, in-flight cap, channel-down behavior |
| Story replay | `content/story.gemini.test.ts`, `fullStory.gemini.test.ts` | Both stories through Gemini's actual request format |
| UI logic | `content/maskText.test.ts` (15) | Placeholder substitution, whitespace variants, short values only when standing alone |
| Background | `background/background.test.ts` (28) | Sender checks, message schemas, daily counter |

### Test data and fixtures

`src/core/sanitizer/story.fixture.ts` holds two made-up messages:

- `STORY`: a family tax and bank message, 13 sensitive values.
- `FULL_STORY`: a loan application with **27 values covering all 14 data types**.

Each has a list of the exact values and types expected and a list of ordinary phrases that must survive. All values are invented. No real personal data is in the repository.

## Security testing present

| Technique | Status |
|---|---|
| Negative and invalid-input testing | Yes: validators reject malformed, oversized and wrong-typed messages; detector false-positive guards |
| Fuzz testing | **No** |
| Property-based testing | **No** |
| Cryptographic known-answer vectors | **No** (round-trip and rejection tests only) |
| Authentication and authorization testing | Sender checks and the reverse-lookup gate are unit tested. There are no user accounts |
| Dependency scanning | `npm audit` run manually: 0 findings, 0 runtime dependencies. Not automated |
| Static analysis | TypeScript strict mode only. No ESLint, no other analyzer |
| Dynamic analysis | Manual live checks in Chrome (below). Not automated |
| Adversarial measurement | `pentest/` harness: evasion matrix, timing, token collisions |

## Manual live checks

Not automated and not in the repository as scripts. Performed against the real sites using made-up data, with a request guard that records the outgoing body. Procedure and pitfalls: [debugging](debugging.md#live-testing). Results: [assessment](../security/pentest-report.md#5-live-verification).

## Performance measurements

The only performance data is the detector timing harness, `pentest/detector-dos.test.ts`.

| | |
|---|---|
| Method | Build an adversarial input of a given size, call `detect()` once, time it with `performance.now()`, grow the size, stop a family after a run over 4 s |
| Environment | Windows 11 Home (build 26200), Intel Core i5-9300H (4 cores, 8 threads, 2.4 GHz), 15.8 GiB usable RAM, Node 22.17.0 |
| Iterations | **One run per size** (no repetition, no warm-up) |
| Metric | Wall-clock milliseconds for one `detect()` call, single thread |
| Datasets | 26 synthetic input families (repeated phone numbers, PANs, emails, name and address cues, long digit runs, dotted and colon runs, SSN-shaped, and so on), plus 1,000,000 characters of ordinary English and a CSV of names, phones and emails |

Selected results:

| Input | Size | Time |
|---|---|---|
| CSV of names, phones, emails | 493,779 characters (24,000 detections) | 196 ms (was 27,623 ms before the detector rewrite) |
| `a.a.a.…` with no `@` | 128,000 characters | 67 ms (was 4,481 ms at 64,000 characters) |
| Repeated phone numbers | 176,000 characters | 76 ms |
| SSN-shaped text | 768,000 characters (32,000 detections) | 1,406 ms (slowest measured) |
| Ordinary English prose | 1,000,000 characters (0 detections) | 231 ms |

These are from the last run (the end of the documentation pass); earlier runs the same day differed by a few percent (for example 189, 71, 72, 1,379 and 237 ms). The "was" figures are from before the rewrite and cannot be re-measured.

Limitations: single runs on one machine, synthetic inputs, detector only. **End-to-end latency in the browser (token round trips to the worker, message passing) is not measured.** The extension's sanitize timeout is 3 seconds; a paste with tens of thousands of *distinct* values can exceed it because each distinct value is a round trip to the background worker, and the send is then blocked (see [limitations](../security/security-limitations.md#large-pastes)).

## Coverage

**Not measured.** No coverage tool is installed and no coverage percentage exists.

## Known test gaps

- No automated end-to-end test in a real browser; live checks are manual.
- No test of the built `dist/` extension.
- No known-answer vectors for AES-GCM or HMAC.
- No fuzzing or property-based tests.
- The popup (`src/popup/index.ts`), the overlay (`ui/overlay.ts`) and the bubble DOM walker (`ui/maskSent.ts`) have no unit tests (they need a DOM); they were checked live.
- `main-world.ts` and `isolated-world.ts` (the entry points) have no unit tests; their logic is in the modules above, which do.
- Only Chrome 153 on Windows was used.
