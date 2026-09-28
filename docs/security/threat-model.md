# Threat model

A formal threat model for the architecture as implemented. Ratings referenced here (`F-nn`) are in the [assessment and risk matrix](pentest-report.md).

Related: [security model](security-model.md), [attack surface](attack-surface.md), [security controls](security-controls.md), [security limitations](security-limitations.md), [trust boundaries](../architecture/trust-boundaries.md), [cryptographic considerations](../cryptography/cryptographic-considerations.md).

## Assets

| ID | Asset | Where it lives | Why it matters |
|---|---|---|---|
| A1 | The user's raw sensitive values | The text box, the outgoing request (before rewriting), extension-world memory during sanitizing | The thing being protected |
| A2 | Placeholders and their equality | The rewritten request, the provider's copy of the chat | Reveal nothing about the value, but equal values give equal placeholders (linkage) |
| A3 | HMAC token key | IndexedDB, extension origin | With it, tokens can be checked against guesses |
| A4 | AES vault key | IndexedDB, extension origin (created only when reverse mapping is used) | Decrypts stored originals |
| A5 | Encrypted originals | `chrome.storage.local` under `vault:…` | Exist **only** if reverse mapping is enabled |
| A6 | Daily counter and settings | `chrome.storage.local` | Low sensitivity; reveal which types of data the user handles |
| A7 | The integrity of the block/override decision | Overlay UI and the private channel | If forged, protection can be turned off silently |
| A8 | The built extension | `dist/` and the browser | If replaced, everything is compromised |

## Threat actors

| Actor | Capability assumed | In scope |
|---|---|---|
| **AI provider (honest-but-curious)** | Reads everything it receives and stores it; can link conversations | **Yes, the primary adversary** |
| **Third-party script in the page** (analytics, ads, a compromised dependency of the site) | Runs in the page's JavaScript world after page load; can read the DOM, patch prototypes, post to `window` | Yes |
| **The site itself, if malicious or compromised** | Everything the previous row can do, plus it controls the request format | Partly. It can read the text box directly, so this is an accepted limit (F-15). Changes to the request format are in scope (F-02, F-17) |
| **Another browser extension** with access to the same page | May run page-world scripts | Partly, same as the page |
| **Local attacker with read access to the browser profile** | Reads files in the profile, including extension storage and IndexedDB | Yes, limited: see A3 to A5 |
| **Compromised host (malware, hostile administrator)** | Full control of the machine or browser | **No.** Nothing CipherLayer does can help |
| **Network observer** | Sees encrypted traffic | Out of scope (TLS is the browser's) |
| **Supply-chain attacker** | Tampers with a development dependency or the build | Yes, limited: see below |
| **The user** | May override warnings out of habit | Yes: a banner that is clicked through habitually gives no protection |

## Security assumptions

- Chrome enforces the boundaries between the page's JavaScript world, the extension's world and the extension's origin, and its Web Crypto and random number generator behave correctly.
- The operating system, the browser and the browser profile are not compromised.
- The content scripts run at `document_start`, before hostile page code. **This is normally true but not guaranteed**, because the build tool's loader imports the real code asynchronously.
- The site's request formats stay as documented. If a site changes them, coverage can silently drop (see F-17).
- Development dependencies and the build tool are not malicious. Runtime dependencies do not exist.
- The user does not click "Send unprotected" without reading the banner.

## Threats and mitigations

| # | Threat | Actor | Asset | Mitigation | Residual |
|---|---|---|---|---|---|
| T1 | Raw values reach the provider in a prompt request | Provider | A1 | Detection and replacement; final scan; fail closed | Values the detector misses; request types not intercepted (F-05, F-17) |
| T2 | A page script forges an override, or answers a sanitize request first, to make a raw send happen | Page script, other extension | A7 | Private `MessageChannel`; validated messages; trusted-click check; closed shadow root | A script that runs before the content scripts and is listening at handshake time (F-01 residual) |
| T3 | A page script uses the extension to tokenize guesses ("oracle") or to fill storage | Page script | A2, A6 | Same channel protection; nothing stored by default; 8 MB cap when storing | As T2 |
| T4 | A request format change makes a prompt request unreadable, silently sending raw text | Site change | A1 | Unreadable body on a prompt endpoint is blocked | A prompt moved to a different path is not intercepted (F-17) |
| T5 | A fresh frame or Worker sends requests without the interceptor | Page script | A1 | Content scripts also run in `about:blank`/`srcdoc` frames | Web Workers are unreachable (F-11 residual) |
| T6 | Detection evasion by invisible characters, separators or encodings | User (accidentally) or attacker-controlled pasted text | A1 | Normalization strips invisible characters and folds look-alikes; separators tolerated | Deliberate encodings (base64, hex, reversed, spelled out, split across messages) (F-04 residual) |
| T7 | Slow input freezes the tab | Pasted text | Availability | Linear-time detector, 1,000,000-character cap | Very large pastes with many distinct values can hit the 3 s timeout and are blocked (F-18) |
| T8 | Local attacker reads the profile and recovers the keys | Local attacker | A3, A4, A5 | No ciphertext stored by default | Key material is on disk; the HMAC key always exists (F-07) |
| T9 | Provider links conversations through equal placeholders | Provider | A2 | Type is part of the signed input | Deterministic by design across conversations (F-14) |
| T10 | A site detects that CipherLayer is installed | Site | Privacy | None effective | Open (F-12) |
| T11 | An untrusted party sends messages to the background worker | Another extension, a web page | A5, A3 | No `externally_connectable`; sender and message validation | None known (F-13) |
| T12 | A malicious development dependency changes the build | Supply chain | A8 | Lockfile; 7 direct dev dependencies; no runtime dependencies; `npm audit` 0 | Not independently verified; no build reproducibility or signing |
| T13 | A hostile page reads the text box before sending | Page, site | A1 | None possible in this design | Accepted (F-15) |
| T14 | The user clicks through the banner habitually | User | A1 | The override needs a real click and shows the reason | Human factor, not addressable in code |

## Data entering and leaving

| Enters | From |
|---|---|
| The user's text | The site's text box, via the request the site builds |
| Site request formats | The site |
| Nothing from any server of CipherLayer's own (there is none) | |

| Leaves | To |
|---|---|
| The rewritten request | The provider (as the site intended, with placeholders) |
| Nothing else. The extension makes no network requests | |

## Not modeled

Behavior against a malicious provider that controls the page and the format at the same time beyond the points above; browsers other than Chrome 153; side channels. See [security limitations](security-limitations.md).
