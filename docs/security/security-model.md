# Security model

What CipherLayer promises, what it does not, and the evidence for each property. Everything here is verified against the code and tests unless marked otherwise. **CipherLayer has not been independently reviewed, and none of these properties has been formally verified.**

Related: [threat model](threat-model.md), [attack surface](attack-surface.md), [security controls](security-controls.md), [security limitations](security-limitations.md), [assessment and risk matrix](pentest-report.md), [architecture](../architecture/overview.md), [cryptographic overview](../cryptography/cryptographic-overview.md).

## Goal

Prevent sensitive-looking values in a message from reaching the AI provider's servers, by replacing them with placeholders in the outgoing request on the user's machine, for the supported sites and request types.

## Scope: what is protected against

- The **provider's servers** (and anything that can read the provider's copy of the conversation) receiving raw values that CipherLayer recognizes, in the prompt requests it intercepts.

## Out of scope: what is not protected against

- **A hostile or compromised page.** The site's own code, third-party scripts on the page, or another extension's page-world script share the page's JavaScript world. They can read the text box before the message is sent. CipherLayer cannot prevent this; it is inherent to how it is built. See [limitations](security-limitations.md#a-hostile-page-can-read-the-text-box).
- Values it does not recognize (see the [detector reference](../reference/detector-reference.md#known-limits)).
- Request types it does not intercept: file uploads, images, voice, and any request other than the prompt (see [coverage gaps](security-limitations.md#coverage-gaps)).
- A compromised computer, browser profile or Chrome itself.
- Anything after the message is sent: the provider still has the placeholders and everything else you wrote.

## Properties and evidence

| # | Property | Evidence |
|---|---|---|
| P1 | A request to a supported site's prompt endpoint contains none of the values CipherLayer detected in it | Detector, sanitizer and story tests (13-value and 27-value stories); Gemini wire tests; live: 0 of 13 and 0 of 27 raw values on the wire |
| P2 | If protection cannot be completed, the message is not sent unless the user explicitly clicks "Send unprotected". Failures covered: sanitizer error, 3 s timeout, malformed or short answer, unreadable body on a prompt endpoint, no readable text where expected, message over 1,000,000 characters, a surviving HIGH-confidence value, channel down | `protectBody.test.ts`, `bodyHandling.test.ts`, `bridge.test.ts`; fail-closed path checked live in an earlier build |
| P3 | With default settings CipherLayer stores no sensitive value, ciphertext or record of a value | `src/vault/index.test.ts`; live: after protecting 13 and then 27 values, storage held only the daily counter and one setting |
| P4 | After startup, only the two content scripts can send or read protection traffic; page scripts cannot forge overrides or sanitize responses through `window` | Design plus `secureChannel.test.ts`, `bridge.test.ts`. **Not attacked live** (see [assessment](pentest-report.md#3-tests-performed)). Residual: [startup race](security-limitations.md#private-channel-startup-race) |
| P5 | Page JavaScript cannot read the toast or press the override button; a script-generated click does not release a send | Live: the overlay's `shadowRoot` is `null` to page JS. The `isTrusted` check is code-reviewed, not exercised by a synthetic click |
| P6 | The background worker acts only on messages from this extension's content scripts on supported sites, with a valid shape and size | `background.test.ts` |
| P7 | The extension has no runtime dependencies and `npm audit` reports 0 findings | `npm audit` (2026-09-24) |
| P8 | The same value gets the same placeholder however it is formatted; the same digits under two types differ | Tokenizer and vault tests |
| P9 | No sensitive value is written to the console | Search of every `console.*` call; error objects are logged (see [logging](../operations/logging.md)) |

## Layers

```mermaid
flowchart TD
  A["Detect: 14 types, normalization, cues"] --> B["Replace with deterministic placeholders"]
  B --> C["Final scan of the sanitized text"]
  C --> D["Fail closed on any failure"]
  D --> E["Private channel and validated messages"]
  E --> F["Background worker: sender and message checks; keys"]
  F --> G["No sensitive data at rest by default"]
```

Each layer is described in [security controls](security-controls.md).

## Trust assumptions

Listed in the [threat model](threat-model.md#security-assumptions). In short: Chrome's extension isolation and Web Crypto work as documented, the operating system and browser profile are not compromised, and the content scripts run before hostile page code (normally true, not guaranteed).

## What is experimental

Everything is a pre-release prototype (v0.1.0). Reverse mapping (the encrypted vault) exists in code but is off, has no user interface, and is not called by anything in the extension. Treat it as experimental and unused.
