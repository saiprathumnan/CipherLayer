# Trust boundaries

Where trust changes in CipherLayer, what crosses each boundary, and what checks it. This is the basis for the [threat model](../security/threat-model.md).

Related: [overview](overview.md), [data flow](data-flow.md), [security model](../security/security-model.md), [security limitations](../security/security-limitations.md).

```mermaid
flowchart LR
  subgraph U["Untrusted: the page's JavaScript world"]
    PAGE["Site code and any script on the page"]
    MAIN["main-world.ts (exposed to page scripts)"]
  end
  subgraph T["Trusted: extension contexts"]
    ISO["isolated-world.ts"]
    BG["Background worker"]
    ST[("Storage and keys")]
  end
  NET["Provider servers (untrusted destination)"]
  PAGE -. "shares globals with" .- MAIN
  MAIN == "B1: private port" ==> ISO
  ISO == "B2: runtime messages" ==> BG
  BG == "B3" ==> ST
  MAIN == "B4: sanitized request" ==> NET
```

## The boundaries

| ID | Boundary | What crosses | Check | Implementation |
|---|---|---|---|---|
| B1 | Page world ↔ extension world | Raw text one way; sanitized text and override decisions the other | Private `MessageChannel` port handed only to the two scripts; every message validated for type, shape and size (256 strings, 1,000,000 characters, id pattern); at most 16 requests in flight | `secureChannel.ts`, `protocol.ts`, `isolatedServer.ts` |
| B2 | Extension world → background worker | Value to tokenize, detection counts | Sender must be this extension's content script on a supported site; message must match exactly one of three schemas; value length ≤ 10,000; counts ≤ 1,000 per type | `background/validate.ts` |
| B3 | Background worker → storage and keys | Keys, optional encrypted originals, counter | Keys are non-extractable `CryptoKey` objects; storage is the extension's own origin; writes stop at 8 MB | `vault/` |
| B4 | Browser → provider | The rewritten request | Fail-closed pipeline (see [data flow](data-flow.md)) | `protectBody.ts` |
| B5 | Extension UI ↔ page DOM | Toast and banner | Closed shadow root; override button ignores non-user clicks | `ui/overlay.ts` |

## Who can see what

| Party | Can read the raw text before it is sent | Can read placeholders | Can read keys |
|---|---|---|---|
| The site's own code and other page scripts | **Yes** (the text box and the request are in their world) | Yes | No |
| Content script, extension world | Yes (it receives it to sanitize) | Yes | No |
| Background worker | Only a value being tokenized | Yes | Yes (sole holder) |
| The provider's servers | **No** (that is the point) | Yes | No |
| Someone with read access to the browser profile on disk | Not from CipherLayer's storage by default (nothing stored); see [limitations](../security/security-limitations.md#key-and-data-at-rest) | Only what the provider showed them | The key material is in the profile's IndexedDB |

## Assumptions behind the boundaries

- Chrome correctly separates the page world, the extension world and the extension's origin.
- Content scripts run before any page script on the site (`document_start`). This is normally true but **not absolute**: the build tool's loader imports the real code asynchronously. See [security limitations](../security/security-limitations.md#private-channel-startup-race).
- The operating system and the browser profile are not compromised.

## Cryptographic boundary

The AES and HMAC keys are created and used only in the background worker (`src/vault/keys.ts`). No other context holds a reference to them. The page-world script and the extension-world script cannot use them; they receive only token suffixes. Details: [key management](../cryptography/key-management.md).
