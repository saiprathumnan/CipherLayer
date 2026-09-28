# Future work

Things that are **not implemented**. This is a list of known gaps and ideas, **not a roadmap**: there are no dates, owners or commitments. Each item says where it comes from. Nothing here should be read as a feature that exists.

Related: [security limitations](../security/security-limitations.md), [assessment and risk matrix](../security/pentest-report.md), [`CipherLayer.md`](../../CipherLayer.md), [changelog](../changelog.md).

## A. Open items from the security assessment

Ranked as in the [risk matrix](../security/pentest-report.md#4-findings-and-risk-matrix). "Ideas" are notes, not evaluated designs.

| ID | Gap | Residual risk | Idea recorded, if any |
|---|---|---|---|
| F-17 | Only the prompt request of each site is intercepted: uploads, images, voice, ChatGPT's logged-out path, Claude edit/retry, Gemini's non-chat modes are uncovered or unverified | **High** | A catch-all guard for unrecognized requests to the provider's own API; sanitizing text-file uploads; a visible warning when a voice or file feature is used. Not started. Would need live verification against each site |
| F-12 | A site can tell the extension is installed (fixed-address web-accessible files, patched natives, overlay element) | Medium | Per-session file addresses break the build tool's loader; a single-file content script that needs no web-accessible chunks would remove the first item. Not started |
| F-14 | The same value gets the same placeholder in every conversation, so a provider can link conversations | Medium (by design) | A per-conversation salt would break the cross-conversation consistency that is also a stated goal; the trade-off is a product decision |
| F-05 | Names, addresses and passwords found only from cues; bare names and addresses are missed | Medium | The design document (§34) describes an optional small local model for contextual classification of sensitive spans, which could cover names; nothing exists |
| F-01 | A hostile script that runs before the content scripts could take the private channel | Medium (residual) | Single-file, synchronously loaded content scripts would remove the asynchronous import that makes the ordering non-absolute |
| F-11 | Web Workers cannot be reached by content scripts | Low | None recorded |
| F-07 | Whether key bytes can be read from the profile's files was never tested | Low | An offline test on a scratch profile |
| F-18 | A paste with tens of thousands of *different* values can exceed the 3-second timeout and is blocked | Low | Batch token requests; end-to-end timing was never measured |
| F-19 | Error objects logged to the console could carry an input snippet | Low | Log a fixed message instead of the error object |
| F-15 | A hostile page can read the text box | Accepted | Needs a separate input the page never sees, or a program outside the browser |
| (none) | One live run showed two prompt requests where one was expected; never reproduced, cause unknown ([security limitations](../security/security-limitations.md#an-unexplained-observation)) | Unknown | Repeat the override scenario many times with request stacks recorded |

## B. Problems found while writing the documentation

| Item | Detail |
|---|---|
| PAN placeholder consistency | The detector accepts `_`, `.` and `/` between PAN characters but the value normalization removes only whitespace and hyphens, so `ABCDE_1234_F` and `ABCDE1234F` get different placeholders (measured; see the [detector reference](../reference/detector-reference.md#known-limits)). Both are protected. Fix: widen the character class in `tokenizer/normalizeValue.ts` and add a test |
| Unused stored setting | `protectionMode: "balanced"` is written on install and never read |
| Unreachable code | Reverse mapping (`reverseLookup`, encrypted storage, `updateSettings`) has no interface and no caller that enables it |
| Popup content | The design document says the popup shows detected data *types*; it shows a total count only |
| Stale comment | `manifest.config.ts` says the isolated world "owns the vault key later"; the background worker owns the keys |
| RFC test vectors | HMAC and AES-GCM are exercised through their properties, not through published test vectors |

## C. Features described in the design document and not implemented

From [`CipherLayer.md`](../../CipherLayer.md). Section numbers refer to that document.

| Feature | Section |
|---|---|
| Security policies (relaxed, balanced, strict, paranoid) and user controls | §25, §26 |
| Custom rules, developer mode | §27, §28 |
| Audit dashboard and privacy-safe logging (beyond the console) | §29, §30 |
| Clipboard protection | §16 |
| Synthetic (format-preserving) replacement, structured synthetic data, entity pseudonymization | §21, §20, §5 (Mode C) |
| Full redaction and random-token modes | §5 (Modes A, D) |
| Provider-specific policies and provider detection beyond three hosts | §33 |
| Local AI classification | §34 |
| Encrypted SQLite vault | Phase 2 |
| Local proxy, Rust engine, document, PDF, DOCX and image OCR protection | Phase 3 |
| CLI, HTTP API, developer SDK | §45, §46, §47 |
| Data types: driving licence, database URLs, custom patterns | §10 |
| Browsers other than Chrome (the design says Chrome/Edge) | §40 |
| IDE, Slack, e-mail and other integrations | Phase 4 |

## D. Project and process gaps

- **No commits.** The repository has no history; nothing is versioned.
- **No license** and **no reporting channel** ([vulnerability reporting](../security/vulnerability-reporting.md)).
- **No CI**, no automated dependency or license checks ([dependency reference](../reference/dependency-reference.md#risks-and-maintenance)).
- **No signed or reproducible build**; the extension is loaded unpacked ([deployment](../operations/deployment.md)).
- **No independent review.**
- **No real-world accuracy measurement** of the detector: the corpus is synthetic ([detector reference](../reference/detector-reference.md#known-limits)).
- **Other browsers and operating systems** were not tested (only Chrome 153 on Windows).

## Keeping this page honest

When an item is done, move it to the [changelog](../changelog.md), update the affected pages, and delete its row here. When a new gap is found, add it here and to the [assessment](../security/pentest-report.md) if it is a security matter.
