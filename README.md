# CipherLayer

A Chrome extension that keeps sensitive-looking values out of AI chats. It finds things like PAN and Aadhaar numbers, phone numbers, emails, card numbers, passwords and addresses in what you type into ChatGPT, Claude or Gemini, and replaces each one with a placeholder such as `<PAN_1a2b3c4d>` **before the message leaves your browser**. The AI works with the placeholder and never receives the original value.

| | |
|---|---|
| Version | 0.1.0 (`package.json`), unreleased |
| Status | Working prototype. Not published to any store. Self-assessed for security, **not independently reviewed** |
| Platform | Google Chrome, Manifest V3. Developed and tested on Chrome 153 on Windows 11 |
| Sites | `chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com` |
| Runtime dependencies | None. Seven development dependencies (build and test tooling only) |
| License | Not specified. `package.json` has `"private": true` and there is no LICENSE file |

## What problem it solves

People paste private information into AI assistants: identity numbers, account details, credentials, addresses. Once sent, that data sits on the provider's servers. CipherLayer changes the request on your machine, so the provider only ever sees placeholders. The design intent is written up in [`CipherLayer.md`](CipherLayer.md); that document is a vision, not a description of what is implemented (see [Project status](#project-status)).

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
