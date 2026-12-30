# CipherLayer

**A privacy firewall for AI chats.** CipherLayer is a Chrome extension that catches sensitive values (PAN and Aadhaar numbers, phone numbers, emails, card numbers, passwords, addresses) in what you type into ChatGPT, Claude or Gemini, and swaps each one for a placeholder such as `<PAN_1a2b3c4d>` **before the message leaves your browser**. The AI works with the placeholder and never receives the original value.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Chrome](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![Tests](https://img.shields.io/badge/tests-528%20passing-brightgreen)
![Runtime deps](https://img.shields.io/badge/runtime%20dependencies-0-blue)
![Status](https://img.shields.io/badge/status-working%20prototype-orange)

<!-- Add a short demo GIF here: type a PAN into Gemini, show the "Protected" toast and the placeholder in the sent message. -->
<!-- ![CipherLayer demo](docs/demo.gif) -->

## What problem it solves

People paste private information into AI assistants: identity numbers, account details, credentials, addresses. Once sent, that data sits on the provider's servers. CipherLayer rewrites the request on your own machine, so the provider only ever sees placeholders. The design vision is in [`CipherLayer.md`](CipherLayer.md); that document describes the full plan, not only what is built (see [Project status](#project-status)).

## Highlights

- **Works at the network layer, not the text box.** It intercepts the site's own `fetch` and XHR prompt requests, including Gemini's form-encoded format, and rewrites them in place.
- **Fails closed.** If anything goes wrong (an error, a timeout, a body it can't read, a message that's too large), the send is blocked until you choose "Send unprotected".
- **Validated detection.** 14 data types, with checksum validation where one exists (Verhoeff for Aadhaar, Luhn for card numbers) and entropy checks for secrets without a fixed format.
- **Real cryptography.** Deterministic placeholders from HMAC-SHA256 with a per-install key; stored values encrypted with AES-256-GCM; both keys are non-extractable Web Crypto keys.
- **Tested like a security tool.** 528 unit and integration tests, plus a separate pentest harness for detector evasion, detector timing (denial of service) and placeholder collision statistics.
- **Zero runtime dependencies.**

## Tech stack

| Area | Technology |
|---|---|
| Language | TypeScript |
| Platform | Chrome extension, Manifest V3 (service worker, isolated and main-world content scripts) |
| Build | Vite + @crxjs/vite-plugin |
| Crypto | Web Crypto API (AES-256-GCM, HMAC-SHA256) |
| Testing | Vitest, fake-indexeddb |

## How it works

```mermaid
flowchart LR
  subgraph Page["Web page"]
    APP["Provider web app"]
    MAIN["main-world.ts<br/>fetch + XHR interceptor"]
  end
  ISO["isolated-world.ts<br/>detect + sanitize + UI"]
  BG["Background worker<br/>keys, token HMAC, counter"]
  NET["AI provider servers"]
  APP -->|"request with raw text"| MAIN
  MAIN <-->|"private MessageChannel"| ISO
  ISO -->|"runtime messages"| BG
  MAIN -->|"request with placeholders"| NET
```

1. The site's own code builds a request containing what you typed.
2. CipherLayer's page-world script catches that request just before it is sent.
3. The extension-world script detects sensitive values and replaces each with a deterministic placeholder.
4. The rewritten request is sent. A toast shows what was protected, and your message bubble is updated to show the same placeholders.
5. If anything goes wrong (error, timeout, a body it cannot read, a message that is too large), the send is **blocked** with a banner and only goes out if you click "Send unprotected".

Details: [architecture overview](docs/architecture/overview.md), [data flow](docs/architecture/data-flow.md).

## What it detects

Fourteen data types: Aadhaar, PAN, phone, email, API key (including JWTs and private-key headers), bank account, credit card, SSN, passport, UPI id, IP address, password/PIN/OTP/CVV, person name, address.

Types with a fixed shape are matched by pattern. **Names, addresses and passwords have no fixed shape, so they are found from cues** such as "my name is", "I live at" or "password:". A bare name with no cue is not detected. Full rules: [detector reference](docs/reference/detector-reference.md).

## Quick start

Requirements: Node.js 22 (developed on 22.17.0) and npm.

```text
npm install
npm run build                # type-checks, then builds the extension into dist/
```

Then in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `dist` folder.
3. Open one of the supported sites.

**After every rebuild, click the reload arrow on the CipherLayer card** (or the extension's old files are gone and protection silently stops), then refresh the chat tab. Confirm it is running: the DevTools console shows `[CipherLayer] fetch + XHR interception installed …` with a build stamp.

## Example

Type into Gemini (all values are made up):

```text
My PAN is ABCDE1234F and my email is jane.doe@example.com, say hi in three words
```

A toast appears: `Protected: 1 PAN, 1 EMAIL`. What Gemini receives:

```text
My PAN is <PAN_9a032a68> and my email is <EMAIL_42b104c1>, say hi in three words
```

The same value always gets the same placeholder (per installation), so the AI can tell that two mentions are the same thing. The eight characters after the type depend on a key generated for your installation, so yours will differ from the ones shown. Your own message bubble shows the placeholders too, and Gemini's reply refers to them.

## Testing

```text
npm test          # 528 unit and integration tests, 37 files
npm run pentest   # detector evasion matrix, detector timing, token-collision statistics
npm audit         # dependency advisories (0 at the time of writing)
```

Coverage is not measured. See [testing](docs/development/testing.md).

## Configuration

There are no environment variables and no configuration file for users. Constants live in source; the full list is in the [configuration reference](docs/reference/configuration-reference.md).

## Security

CipherLayer defends against the **provider's servers and the network path** receiving raw values. It does **not** defend against a hostile or compromised web page, which runs in the same JavaScript world and can read the text box before it is sent. Read the [security model](docs/security/security-model.md) and the [security limitations](docs/security/security-limitations.md) before relying on it. The assessment record, with a risk matrix, is in [docs/security/pentest-report.md](docs/security/pentest-report.md).

Main limitations, in short:

- Only each site's prompt request is intercepted. **File uploads, images, voice mode and other request types are not covered.**
- Names and addresses with no cue are not detected.
- A website can tell the extension is installed.
- Same value, same placeholder in every chat, so a provider can link conversations that mention the same identifier.

## Project structure

```text
src/
  core/          detector, sanitizer, tokenizer (pure, no browser APIs)
  vault/         keys, AES-GCM, storage, settings
  browser/       provider adapters (ChatGPT, Claude, Gemini)
  content/       interceptors, private channel, overlay UI, bubble masking
  background/    service worker: vault access, message checks, daily counter
  popup/         toolbar popup
pentest/         security test harness (not part of npm test)
docs/            documentation
```

Full tree: [project structure](docs/development/project-structure.md).

## Documentation

Start at [docs/README.md](docs/README.md).

## Contributing

There is no contributing guide yet. The one rule the project follows: **documentation changes in the same change as the code** (see [development workflow](docs/development/development-workflow.md)).

## Project status

| Area | State |
|---|---|
| Detection of 14 data types, placeholders, fail-closed sending | Implemented and tested |
| ChatGPT, Claude, Gemini prompt requests | Implemented; Gemini and the request formats were verified live, ChatGPT and Claude on earlier work |
| Reverse mapping (restoring placeholders locally) | The storage and lookup code exists but is **off by default, has no user interface, and nothing in the extension calls it** |
| Protection modes (Strict / Balanced / Relaxed), custom rules, audit dashboard, clipboard protection, local proxy, CLI, SDK | **Planned in the design document, not implemented** |
| Store release, license, independent security review | Not done |

The list of open security items is in [docs/security/pentest-report.md](docs/security/pentest-report.md); documentation gaps are in [docs/documentation-audit.md](docs/documentation-audit.md).

## At a glance

| | |
|---|---|
| Version | 0.1.0, unreleased |
| Status | Working prototype, not yet on the Chrome Web Store. Security self-assessed, not independently reviewed |
| Platform | Google Chrome, Manifest V3. Developed and tested on Chrome 153, Windows 11 |
| Sites | `chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com` |
| License | Not chosen yet (no LICENSE file) |
