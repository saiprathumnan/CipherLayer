# Message protocol

The exact messages the scripts exchange, with schemas, limits and errors. All values are read from `src/content/shared/protocol.ts`, `src/content/shared/secureChannel.ts`, `src/background/validate.ts` and `src/background/index.ts`.

Related: [overview](overview.md), [data flow](../architecture/data-flow.md), [trust boundaries](../architecture/trust-boundaries.md), [security controls](../security/security-controls.md), [threat model](../security/threat-model.md).

## The startup handshake

Sent on `window` (via `window.postMessage`) once, at load. Each message is `{ channel: "cipherlayer/handshake", kind }`. Only messages whose `event.source` is the same window are considered.

| `kind` | Sent by | Meaning | Handled by |
|---|---|---|---|
| `main-ready` | Page-world script, at load and again on hearing `isolated-ready` | "I am here" | Extension-world script |
| `isolated-ready` | Extension-world script, at load | "I am here" | Page-world script (answers with `main-ready`) |
| `port` | Extension-world script, once, on the first `main-ready` | Carries one end of a new `MessageChannel` as a **transferred** object | Page-world script (takes the first port that arrives, then stops listening) |

After the port is taken, both sides remove their `window` listeners. A later handshake message, for instance from a page script, is ignored.

### Channel-down notice

If the private channel never comes up, the page-world script posts `{ channel: "cipherlayer/notice", kind: "channel-down" }` on `window`. The extension-world script shows an **informational** banner (no override button). This message is unauthenticated by design and carries no authority; the worst a forged one can do is show that banner.

## The private channel

After the handshake all traffic uses the port. Every message has a `kind` and an `id`.

### `id`

String matching `/^[A-Za-z0-9._-]{1,64}$/`. The page-world script generates `Date.now().toString(36) + "-" + counter.toString(36)`.

### Page world → extension world

| Message | Fields | Validation (`parseMainToIsolated`) |
|---|---|---|
| `sanitize-request` | `id`, `texts: string[]` | Array of strings, at most **256** items, at most **1,000,000** characters in total |
| `blocked` | `id`, `reason` | `reason` must be one of the six values below |

Blocked reasons: `schema-mismatch`, `sanitize-failed`, `sanitize-timeout`, `final-scan-failed`, `unreadable-body`, `input-too-large`. Meanings: [data flow](../architecture/data-flow.md#blocked-sends).

### Extension world → page world

| Message | Fields | Validation (`parseIsolatedToMain`) |
|---|---|---|
| `sanitize-response` | `id`, `sanitizedTexts: string[]`, `protectedCount: number` | At most 256 strings, at most 2,000,000 characters in total; `protectedCount` a non-negative integer |
| `sanitize-error` | `id`, `message: string` | `message` truncated to 200 characters; a diagnostic only, never user text |
| `user-override` | `id` | Only honored for an `id` that is currently waiting; otherwise ignored |

Anything that fails validation is dropped silently (unknown kind, bad `id`, wrong types, over-limit).

### Timing and limits

| Value | Setting |
|---|---|
| Wait for a sanitize answer | 3,000 ms (`SANITIZE_TIMEOUT_MS`), then `sanitize-timeout` |
| Wait for the port to come up | The same 3,000 ms |
| Waiting for the user's override | No timeout, by design |
| Requests in flight on the extension side | At most 16; the 17th gets a `sanitize-error` ("too many requests in flight") |

### Example

```json
{ "kind": "sanitize-request", "id": "m1x9k2-1", "texts": ["My PAN is ABCDE1234F"] }
```
```json
{ "kind": "sanitize-response", "id": "m1x9k2-1", "sanitizedTexts": ["My PAN is <PAN_9a032a68>"], "protectedCount": 1 }
```

## Messages to the background worker

Sent with `chrome.runtime.sendMessage` from the extension-world script. The worker first checks the **sender** (`isTrustedSender`): the extension id must be this extension's, the message must come from a tab, and the sender's origin, URL or top-level tab URL must be a supported site. Then it validates the message (`validateMessage`). A message that fails either check gets no response (the listener returns `false`).

| `type` | Fields | Validation | Response |
|---|---|---|---|
| `cipherlayer/vault-get-or-create-token` | `dataType`, `normalizedValue`, `originalValue` | `dataType` in the 14 known types; both values non-empty strings of at most **10,000** characters | `{ suffix }` or `{ error }` |
| `cipherlayer/detections` | `counts: { [dataType]: integer }` | At least one entry; keys known types; each integer from 1 to **1,000** | `{ ok: true }` |
| `cipherlayer/vault-reverse-lookup` | `dataType`, `suffix` | `suffix` matches `/^[0-9a-f]{8,64}$/` | `{ value }` (string or `null`) or `{ error }`. **No code in the extension sends this message** |

Example:

```json
{ "type": "cipherlayer/vault-get-or-create-token", "dataType": "PAN", "normalizedValue": "ABCDE1234F", "originalValue": "abcde1234f" }
```
```json
{ "suffix": "9a032a68" }
```

`{ error }` carries an error message truncated to 160 characters.

### Per-message summary

There is no HTTP layer, so there are no status codes; a reply is an object or, when a check fails, no reply.

| Message | Authentication | Authorization | Errors | Security considerations |
|---|---|---|---|---|
| `vault-get-or-create-token` | `sender.id` equals this extension's id; sender has a tab whose origin, URL or tab URL is a supported site | None beyond that. Any content script of this extension on a supported site may request a token | `{ error }` (key or storage failure, vault full); no reply if the sender or shape check fails | The reply is a token suffix, never a key. A page cannot reach this message: it is sent from the extension world. `originalValue` is used only if reverse mapping is enabled |
| `detections` | Same | Same | No reply on a failed check | Counts only, per type, each 1–1,000; cannot carry values |
| `vault-reverse-lookup` | Same | **The `reverseMappingEnabled` setting**, checked inside `reverseLookup`; disabled returns `null` | `{ error }` on decryption or storage failure | The only path that can release a decrypted original. **No code sends it**; kept gated so there is exactly one place that can |
| `sanitize-request` / `blocked` (port) | Possession of the port: only the two content scripts ever hold it | None | Dropped silently if invalid | Raw text crosses here, because it is already in the page world |
| `sanitize-response` / `sanitize-error` / `user-override` (port) | Possession of the port | `user-override` is honored only for an `id` that is waiting, and is sent only after a real user gesture on the banner button | Dropped silently if invalid | A page script cannot obtain the port, so it cannot answer or release a send (residual: [startup race](../security/security-limitations.md#private-channel-startup-race)) |

## Error handling

| Where | What happens |
|---|---|
| Invalid message on the private port | Dropped; no reply |
| Sanitizer throws | Extension world sends `sanitize-error`; page world rejects with `sanitize-failed` and blocks the send |
| No answer in 3 s | `sanitize-timeout`; blocked |
| Worker rejects a message | The content script's request receives no usable answer; `vaultTokenProvider` throws; the send is blocked |
| Malformed `sanitize-response` (wrong length, non-string) | Treated as `sanitize-failed`; blocked, never sent raw |

## Security considerations

- The port is created by the extension-world script and transferred to the page-world script; page scripts never receive it. Residual risk and its conditions: [security limitations](../security/security-limitations.md#private-channel-startup-race).
- The page-world script captures `MessageEvent.prototype.data` and `MessagePort.prototype.postMessage` at load so later prototype changes by page scripts cannot read or alter port traffic. Anything that ran *before* it is out of reach of this.
- Raw text crosses the port from the page world to the extension world; that is inherent, because the text is already in the page's world.

Tests: `src/content/shared/protocol.test.ts`, `secureChannel.test.ts`, `src/content/bridge.test.ts`, `src/background/background.test.ts`.
