# Architecture overview

CipherLayer is a Chrome extension (Manifest V3) with no server component. All processing happens in the user's browser.

Related: [component architecture](component-architecture.md), [data flow](data-flow.md), [trust boundaries](trust-boundaries.md), [threat model](../security/threat-model.md), [cryptographic overview](../cryptography/cryptographic-overview.md).

## The idea in one paragraph

The site's own code builds a request that contains what the user typed. A script running inside the page catches that request just before it is sent, hands the text to a second script (with access to extension features) that finds sensitive values and replaces them with placeholders, and then sends the rewritten request. The request body is the ground truth of what leaves the machine, which is why the interception point is the network call and not the text box on screen.

## Execution contexts

A Chrome extension runs code in separate contexts, and CipherLayer uses three plus a popup. This is the central design fact: **what each context can and cannot see decides where each piece of logic lives.**

| Context | File | Runs in | Can use `chrome.*` APIs | Visible to page scripts |
|---|---|---|---|---|
| Page-world script ("MAIN") | `src/content/main-world.ts` | The page's own JavaScript world | No | **Yes** — same globals as the site |
| Extension-world script ("ISOLATED") | `src/content/isolated-world.ts` | A separate JavaScript world attached to the same page | Yes | No (page scripts cannot reach its variables; both worlds share the DOM) |
| Background service worker | `src/background/index.ts` | The extension's own origin | Yes | No |
| Popup | `src/popup/` | The extension's own origin | Yes | No |

Both content scripts are injected by the manifest at `document_start` on the four supported sites, in every frame including `about:blank` frames the page creates (`manifest.config.ts`).

Implementation: `manifest.config.ts`, `src/content/`, `src/background/`, `src/popup/`.

## System diagram

```mermaid
flowchart TB
  subgraph Site["Supported site (chatgpt.com, claude.ai, gemini.google.com)"]
    APP["Provider web app"]
    subgraph MAINW["Page JavaScript world"]
      MAIN["main-world.ts<br/>patches fetch and XMLHttpRequest<br/>adapters, protectBody, mainBridge"]
    end
    subgraph ISOW["Extension JavaScript world (same page)"]
      ISO["isolated-world.ts<br/>detector, sanitizer, overlay, bubble masking<br/>isolatedServer, vaultTokenProvider"]
    end
  end
  subgraph EXT["Extension origin"]
    BG["Background service worker<br/>message validation, vault, HMAC, daily counter"]
    POP["Popup"]
    STO[("chrome.storage.local")]
    IDB[("IndexedDB: vault keys")]
  end
  NET["Provider servers"]

  APP --> MAIN
  MAIN <-->|"MessageChannel port"| ISO
  ISO -->|"chrome.runtime.sendMessage"| BG
  BG --> STO
  BG --> IDB
  POP --> STO
  MAIN -->|"rewritten request"| NET
```

## Subsystems

| Subsystem | Purpose | Location |
|---|---|---|
| Core library | Detect sensitive values, replace them with placeholders, derive tokens. Pure functions with no browser dependency | `src/core/` |
| Vault | Keys, AES-GCM encryption, storage of optional encrypted originals, settings | `src/vault/` |
| Provider adapters | Know each site's prompt endpoint and request format | `src/browser/adapters/` |
| Interceptors | Catch outgoing requests in the page: `fetch` wrapper, XHR deferral, shared fail-closed logic | `src/content/main-world.ts`, `xhrIntercept.ts`, `protectBody.ts` |
| Private channel | A `MessageChannel` port shared only by the two content scripts. It is private because page scripts never receive the port, not because messages are cryptographically authenticated | `src/content/shared/secureChannel.ts`, `protocol.ts`, `mainBridge.ts`, `isolatedServer.ts` |
| User interface | Toast, blocked banner, on-screen placeholder masking, popup | `src/content/ui/`, `src/content/maskText.ts`, `src/popup/` |
| Background worker | Sole holder of vault keys; validates and serves messages; counts protections | `src/background/` |

## Key design properties (verified in code and tests)

- **Fail closed.** If sanitizing errors, times out (3 s), returns a malformed answer, if the body cannot be read, or if the message exceeds 1,000,000 characters, the send is blocked with a banner. Only an explicit, real user click on "Send unprotected" releases it. Implementation: `src/content/protectBody.ts`, `mainBridge.ts`.
- **Nothing sensitive is stored by default.** Tokens are computed from a per-installation secret key and nothing is written. Encrypted originals are written only if reverse mapping is enabled. Implementation: `src/vault/index.ts`.
- **No network calls of its own.** The extension makes no requests to any server. It only rewrites the site's own requests.
- **Keys live only in the background worker.** The content scripts cannot reach them; they ask the worker for tokens. Implementation: `src/vault/keys.ts`, `src/content/vaultTokenProvider.ts`.

## What is not in the architecture

Named in the design document, not present in the repository: a policy engine with protection modes, custom rules, an audit dashboard, clipboard protection, a local proxy, a Rust engine, a CLI and an SDK. See [future work](../research/future-work.md).
