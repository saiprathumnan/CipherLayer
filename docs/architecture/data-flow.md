# Data flow

What happens to a message from the moment the user presses Send. All values below are verified against the code (`src/content/`, `src/core/`, `src/vault/`, `src/background/`) and against live runs on Gemini.

Related: [overview](overview.md), [trust boundaries](trust-boundaries.md), [message protocol](../api/message-protocol.md), [detector reference](../reference/detector-reference.md), [vault and tokens](../cryptography/vault-and-tokens.md).

## Startup: the private channel

Both content scripts start at `document_start`, in an order Chrome does not guarantee. They find each other with a small handshake on `window` and then move to a private `MessageChannel`. After that, no CipherLayer traffic uses `window`.

```mermaid
sequenceDiagram
  participant M as main-world.ts (page world)
  participant W as window
  participant I as isolated-world.ts (extension world)
  M->>W: main-ready
  I->>W: isolated-ready
  W-->>M: isolated-ready (heard)
  M->>W: main-ready (again)
  W-->>I: main-ready
  Note over I: creates a MessageChannel, keeps port1
  I->>W: port (carries port2, transferred)
  W-->>M: port
  Note over M,I: both remove their window listeners, all further traffic is on the port
```

Implementation: `src/content/shared/secureChannel.ts`. Limits of this design: [security limitations](../security/security-limitations.md#private-channel-startup-race).

## A protected send

```mermaid
sequenceDiagram
  participant App as Provider web app
  participant M as main-world.ts
  participant I as isolated-world.ts
  participant B as Background worker
  participant N as Provider server
  App->>M: fetch(...) or xhr.send(body)
  Note over M: adapter.matchesRequest(path, method)?<br/>no: send unchanged, immediately
  M->>M: readBody, codec.decode, extractUserTexts
  M->>I: sanitize-request {id, texts} (private port)
  I->>I: validate message, detect(), sanitize()
  loop each distinct value
    I->>B: vault-get-or-create-token
    B->>B: validate sender and message, HMAC
    B-->>I: {suffix}
  end
  I-->>M: sanitize-response {id, sanitizedTexts, protectedCount}
  M->>M: check answer shape, final scan, writeBack, serialize, encodeBody
  M->>N: request with placeholders
  I->>I: toast, mask the on-screen message
  I->>B: detections {counts}
```

Step by step:

1. **Match.** For `fetch` the wrapper is `interceptedFetch`; for XHR the patched `send`. Only requests the site's adapter claims (`matchesRequest`) are touched; everything else is forwarded on the same tick. An XHR that is claimed is *deferred*: `send` returns immediately and the real send happens after sanitizing (`src/content/xhrIntercept.ts`). A synchronous XHR to a protected endpoint is refused, because it cannot wait.
2. **Read the body.** `readBody` (`protectBody.ts`) turns a string, UTF-8 bytes, gzip bytes or a Blob into text. Nothing (`absent`) means there is nothing to protect. A body that cannot be read (`FormData`, `URLSearchParams`, a stream, binary that is not text) is `unreadable`; on a **prompt endpoint** it is blocked with reason `unreadable-body`.
3. **Decode and extract.** The adapter's codec turns the text into a structure and `extractUserTexts` returns the user's strings and where they sit. `null` means "not a prompt request" (sent unchanged); an empty list means "looked like one but no text found" (blocked, `schema-mismatch`).
4. **Size check.** More than 256 strings or more than 1,000,000 characters in total is blocked (`input-too-large`).
5. **Sanitize** over the private port (3 s timeout). In the extension world each string goes through `detect()` then `sanitize()`. Each distinct value needs a token from the background worker, which validates the sender and message and computes the HMAC (see [vault and tokens](../cryptography/vault-and-tokens.md)).
6. **Check the answer.** It must be an array of strings of the same length as the request. Anything else is blocked (`sanitize-failed`), because a short answer would leave text unprotected.
7. **Final scan.** `finalScanFindsResidualSecret` re-runs detection on the sanitized text; any remaining HIGH-confidence value blocks the send (`final-scan-failed`). Our own placeholders are never re-detected.
8. **Write back and send.** Sanitized strings are written into the decoded structure, serialized in the original wire format, re-encoded in the original body form (string, bytes, Blob, gzip), and sent.
9. **After sending.** The extension world shows the toast, sends one `detections` message to the background worker (counts per type), and rewrites the user's raw values in the on-screen message bubble to their placeholders (`maskSentMessages`), watching for 15 s in case the bubble appears late. It never edits anything the user can type into.

## Blocked sends

Any failure above ends in `blockedUntilOverride(reason)`: the page-world script asks the extension world to show a banner, and the send **stays pending indefinitely** until the user clicks "Send unprotected". The click is only accepted if it is a real user gesture (`event.isTrusted`). There is no automatic release and no timeout on this wait. If the private channel is not up at all, the send stays blocked and, provided the extension-world script is running to show it, an informational banner says to reload the tab (no override is offered). If the page-world script is running but the extension-world script is not (a half-loaded state), the send stays blocked with no banner. If neither is running (extension disabled or removed), nothing is intercepted at all.

| Reason | Meaning |
|---|---|
| `schema-mismatch` | A prompt request with no user text where expected |
| `sanitize-failed` | The extension world errored or answered wrongly |
| `sanitize-timeout` | No answer within 3 s |
| `final-scan-failed` | A HIGH-confidence value survived sanitizing (the sanitized body is sent if the user overrides) |
| `unreadable-body` | A prompt request body that cannot be read |
| `input-too-large` | Over the size limit |

## Data at rest and data leaving

| Data | Where it goes |
|---|---|
| The user's raw text | Page memory and the site's own composer (unavoidable); the private port to the extension world; never to storage; never to the network by CipherLayer |
| Sanitized text | The provider, in the rewritten request |
| Tokens | Computed in the background worker; stateless by default |
| Encrypted originals | `chrome.storage.local` under `vault:TYPE_suffix`, **only if reverse mapping is enabled** |
| Keys | IndexedDB in the extension's origin (`cipherlayer-vault-keys`) |
| Daily counter and one setting | `chrome.storage.local` (`detectionsToday`, `protectionMode`, and `cipherlayer-settings` if changed) |
| Diagnostics | Browser console only; see [logging](../operations/logging.md) |
