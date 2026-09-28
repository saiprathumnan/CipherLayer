# Changelog

Changes to CipherLayer and its documentation.

**Read this first.** The repository has **no commits**, so there is no history to derive this from. The entries below are reconstructed from the [security assessment](security/pentest-report.md), the code, and notes made during development. They are **not a dated log**; only dates that were recorded are given. Nothing has been released: `package.json` says `0.1.0`, `private: true`.

Related: [future work](research/future-work.md), [documentation status](documentation-status.md).

Format: based on Keep a Changelog headings (Added, Changed, Fixed, Security, Removed, Documentation). Add new entries at the top of the newest section.

## 0.1.0 (unreleased)

### Added

- Chrome Manifest V3 extension with an isolated-world script (detector, sanitizer, interface) and a page-world script that patches `fetch` and `XMLHttpRequest`, plus a background service worker that owns the keys.
- Provider adapters for ChatGPT (`fetch`), Claude (`fetch`, both `/completion` and `/title`) and Gemini (`XMLHttpRequest`, form field `f.req` wrapping JSON).
- Detector with 14 data types: Aadhaar, PAN, phone, e-mail, API key (including JWTs and PEM private-key headers), bank account, credit card, SSN, passport, UPI id, IP address (v4 and v6), password/PIN/OTP/CVV, person name, address. Passwords, names and addresses are detected from cues.
- Unicode normalization before matching (invisible characters, combining marks, homoglyphs, native-script digits) with exact offset mapping.
- Keyed placeholders `<TYPE_xxxxxxxx>` (HMAC-SHA-256, 8 hex characters).
- Final scan and a blocked-send banner with reasons; "Send unprotected" needs a real user click.
- On-screen rewrite of the sent message to show placeholders.
- Toolbar popup with a daily "values protected" count.
- Two fixture stories of made-up values (13 and 27 values, all 14 types) used by tests and live checks.
- The `pentest/` harness (detector evasion matrix, detector time, token collision) and `npm run pentest`.
- Documentation set under `docs/` and a root `README.md` (this pass).

### Changed

- **Renamed VeilForge to CipherLayer (2026-09-24)**, in code, comments, manifest, package, documents, message and channel ids, and the overlay element id. Persisted names changed too (IndexedDB `cipherlayer-vault-keys`, storage key `cipherlayer-settings`); data stored under the old names, which existed only in test profiles, was not migrated. The working folder is still `D:\veilforge`.
- Token suffix from 6 to 8 hex characters. The same value now gets a different placeholder than under earlier builds.
- Data type included in the HMAC input, so the same digits under two types get different placeholders.
- The vault is stateless by default: originals are stored only if reverse mapping is enabled, which currently has no interface.
- The daily counter is stored as `{ date, counts }` and resets each local day (it used to be a running total).
- The original story fixture now expects `Rahul Verma` to be protected (it used to require that it pass through).
- Console lines are `info` level, so they show at DevTools' default levels.
- Requests over 1,000,000 characters and prompt bodies that cannot be read are blocked instead of being scanned or sent.
- After every rebuild the unpacked extension must be reloaded in `chrome://extensions`.

### Fixed

Bugs B-01 to B-12 in the [assessment](security/pentest-report.md#6-ordinary-bugs): the counter never resetting, placeholder text in the popup, a short sanitize answer leaving texts raw, blocked sends polling forever, an overstated key comment, stale documentation (this pass), a dropped pair of Aadhaar numbers, hidden console lines, password-detector false positives on closing punctuation, a name-pattern escape corruption, a visible 3-digit CVV on screen, and a silent pentest script.

### Security

Findings F-01 to F-19 in the [assessment](security/pentest-report.md#4-findings-and-risk-matrix). Highlights:

- Private `MessageChannel` between the two content scripts; every message validated for type, shape and size (F-01).
- Unreadable request bodies on prompt endpoints are blocked (F-02); plain-byte and `Blob` bodies are read and rewritten in their original form.
- Detector made linear-time: a 494,000-character paste went from 27.6 s to about 0.2 s (F-03).
- Closed shadow root and trusted-click check on the warning banner (F-10).
- Content scripts also run in frames the page creates (F-11).
- Background handlers check the sender and the message shape (F-13).
- Development-toolchain vulnerabilities removed; `npm audit` reports 0 (F-16).

**Still open:** F-17 (uploads, images, voice and other request types are not covered), F-12 (the extension can be detected by a site), F-14 (same value, same placeholder everywhere), F-18, F-19 and the residuals of F-01, F-05 and F-11. See [security limitations](security/security-limitations.md) and [future work](research/future-work.md).

### Deprecated

- Nothing. No feature has been released, so nothing has been deprecated.

### Removed

- The stale `docs/01-overview.md`, which linked to documents 02–18 that were never written, was moved to [`research/original-design-overview.md`](research/original-design-overview.md) with a banner listing where it differs from the code.

### Documentation

- Full documentation set written from the source code and measured results: architecture, cryptography, API, development, security, operations, reference and research sections, with a [documentation audit](documentation-audit.md) and [status](documentation-status.md).
- `CipherLayer.md` now begins with a banner saying it is a design vision, not a description of the software.
- `.gitignore` extended (secret-like files, logs, editor files).
- Two behaviors found while documenting and recorded, not fixed: PAN placeholders differ when the separators are `_`, `.` or `/` ([detector reference](reference/detector-reference.md#known-limits)); and the unused stored `protectionMode` setting ([configuration reference](reference/configuration-reference.md#storage-keys)).

## Test and verification state at the time of writing

| | |
|---|---|
| Unit and integration tests | 528 passing across 37 files (`npm test`, 2026-09-24) |
| Type check | Clean (`tsc --noEmit`) |
| `npm audit` | 0 vulnerabilities |
| Evasion matrix | 110 cases: 86 covered, 0 partial, 24 missed |
| Live check | Gemini, throwaway logged-out profile, both stories: 0 raw values on the wire |

The first four rows (tests, type check, audit, evasion matrix) were re-run at the end of the documentation pass and matched, as did the token-collision and timing figures from `npm run pentest`. The live browser check was **not** repeated during it; that figure comes from the [assessment](security/pentest-report.md). Re-run before relying on any of them; see [testing](development/testing.md).
