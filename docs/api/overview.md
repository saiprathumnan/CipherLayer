# Interfaces overview

CipherLayer has **no network API, no command-line interface and no SDK**. There are no endpoints, no authentication scheme, no status codes and no environment variables. The extension makes no requests of its own.

Related: [message protocol](message-protocol.md), [adapter interface](adapter-interface.md), [library modules](library-modules.md), [architecture](../architecture/overview.md), [configuration reference](../reference/configuration-reference.md).

The design document ([`CipherLayer.md`](../../CipherLayer.md) §45 to §47) describes a CLI, a local API and a developer SDK. **None of them exist in this repository.** See [future work](../research/future-work.md).

## The internal interfaces that do exist

| Interface | Between | Documented in |
|---|---|---|
| Private channel protocol | Page-world script ↔ extension-world script (a `MessageChannel` port) | [message protocol](message-protocol.md#the-private-channel) |
| Startup handshake | The same two scripts, once, on `window` | [message protocol](message-protocol.md#the-startup-handshake) |
| Background messages | Extension-world script → background worker (`chrome.runtime.sendMessage`) | [message protocol](message-protocol.md#messages-to-the-background-worker) |
| Provider adapter and body codec | Interceptors ↔ per-site request knowledge | [adapter interface](adapter-interface.md) |
| Library functions | Between modules (detector, sanitizer, tokenizer, vault, interceptors) | [library modules](library-modules.md) |
| Stored data | Worker and popup ↔ `chrome.storage.local`, IndexedDB | [configuration reference](../reference/configuration-reference.md#storage-keys) |

None of these is a public, versioned API. They are internal contracts that can change; the tests beside each module are the executable specification.

## Authentication and authorization

There are no users, accounts or credentials. The only access control is:

- Which script may send which message (the private port is handed only to the two content scripts; the background worker checks the sender is this extension's content script on a supported site). See [trust boundaries](../architecture/trust-boundaries.md).
- The setting gate on reverse lookup (`reverseMappingEnabled`, default off).

## Errors

Errors are internal and become one of the user-visible [blocked reasons](../architecture/data-flow.md#blocked-sends). The message-level error shapes are in the [message protocol](message-protocol.md#error-handling).
