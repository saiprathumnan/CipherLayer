# Attack surface

Every place an outside party can interact with CipherLayer, and what guards it.

Related: [threat model](threat-model.md), [trust boundaries](../architecture/trust-boundaries.md), [security controls](security-controls.md), [message protocol](../api/message-protocol.md), [configuration reference](../reference/configuration-reference.md).

| Surface | Exists? | Detail | Guard |
|---|---|---|---|
| **Network interfaces** | No listening ports, no servers, no requests of its own | The extension only rewrites requests the site makes. `npm run dev` starts a Vite dev server on port 5173 during development only | None needed at runtime. Do not run the dev server on an untrusted network |
| **HTTP API** | No | | |
| **CLI** | No | | |
| **Page-visible patches** | Yes | `window.fetch` and `XMLHttpRequest.prototype.open/send/abort` are replaced on the four sites. A page can tell they are not native | None (see F-12) |
| **Web-accessible files** | Yes | Five build files are readable by the four supported sites at a fixed `chrome-extension://<id>/…` address, so a site can probe whether the extension is installed | None; the per-session URL option breaks the build tool's loader |
| **DOM footprint** | Yes | `#cipherlayer-overlay-host` element appears after the first toast or banner; the shadow root is closed | Closed shadow root |
| **`window` messages** | Yes, minimal | The startup handshake, and an informational `channel-down` notice with no authority | Handshake is one-shot; the notice can only show a non-overridable banner |
| **Private channel port** | Yes | The two content scripts only | Port never given to page scripts; message validation and limits |
| **Extension messaging** | Yes | `chrome.runtime.sendMessage` to the background worker. **No `externally_connectable`**, so web pages and other extensions cannot address it directly | Sender check and message validation |
| **Storage** | Yes | `chrome.storage.local` and IndexedDB in the extension origin | Origin isolation; nothing sensitive stored by default |
| **File inputs** | No | The extension reads no files | |
| **Configuration** | No user configuration files or environment variables | One setting in storage, `reverseMappingEnabled` (no UI) | |
| **Dependencies** | Development only | 7 direct, 126 locked packages, all development | Lockfile; `npm audit` |
| **Cryptographic interfaces** | Web Crypto only | AES-GCM, HMAC | Non-extractable keys, worker only |
| **Authentication** | None | No accounts | |
| **Logs** | Browser console only | Build stamp, host, error objects | No user text logged |
| **Build and deployment pipeline** | Yes | `npm run build` (TypeScript, Vite, the CRXJS plugin), manual "Load unpacked". No CI, no signing, no store release | None beyond the lockfile |
| **Input the extension parses** | Yes | Outgoing request bodies (JSON, form field, gzip), all of which the site controls | Bounded regexes, 1,000,000-character cap, strict validation of internal messages; a body that cannot be read on a prompt endpoint is blocked |

## Input handling summary

The extension parses text it does not control: the user's message and the site's request bodies. The parsing risks measured were algorithmic (slow patterns) and evasion by unusual characters; both were addressed and are tracked in the [assessment](pentest-report.md). There is no `eval`, `Function`, `innerHTML`, `document.write` or `Math.random` in shipped source (checked by search).
