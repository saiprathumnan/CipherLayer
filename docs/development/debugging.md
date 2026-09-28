# Debugging

How to tell what CipherLayer is doing, and the problems that actually occurred during development.

Related: [setup](setup.md), [testing](testing.md), [logging](../operations/logging.md), [data flow](../architecture/data-flow.md), [deployment](../operations/deployment.md).

## Is it running?

Open DevTools on a supported site and look in the Console (default levels; the lines are `info`):

```text
[CipherLayer] content script loaded on gemini.google.com (build 0924-1929)
[CipherLayer] fetch + XHR interception installed (MAIN world) — provider: gemini (build 0924-1929)
```

| You see | Meaning |
|---|---|
| Both lines | Running; the build stamp says which build |
| `Failed to fetch dynamically imported module: chrome-extension://…/main-world….js` | Chrome is running an **old build's files** that no longer exist. Reload the extension, then refresh the tab |
| Nothing | The extension is disabled or not loaded, the site is not supported, or the tab was open before install (refresh it) |
| `no adapter for hostname … interception NOT installed` | The script ran on a host with no adapter; nothing is intercepted |

## What the banners mean

The blocked banner names the reason; see [data flow](../architecture/data-flow.md#blocked-sends). The banner text ends with `[build …]`, so a screenshot shows which build produced it. A banner without a stamp came from an old, still-running script.

## The toast and the closed shadow root

The toast (`Protected: …`) lasts about 3.5 seconds and lives in a **closed** shadow root, so `document.getElementById("cipherlayer-overlay-host").shadowRoot` is `null` from page JavaScript by design. To read it, take a screenshot immediately, or use DevTools Protocol `DOM.getDocument` with `pierce: true`.

## Problems that occurred, and the fix

| Problem | Cause | Fix |
|---|---|---|
| Protection silently stops after a rebuild | `dist/` asset names change on every build; Chrome keeps running the old, now-missing files | Reload the extension after every build |
| Extension disabled after a reload in a scratch profile | Developer mode was off; Chrome disables unpacked extensions on reload (`unsupportedDeveloperExtension`) | Turn Developer mode on (`chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true})` on the extensions page) |
| Neither content script starts and prompts go out raw | `use_dynamic_url: true` on the web-accessible resources breaks the build tool's loader ("Denying load of chrome-extension://…") | Keep `use_dynamic_url` false; do not retry with this loader |
| `dist/` missing after running another tool | Not established. It was observed once, after running a tool that loads `vite.config.ts` (`vite-node`) between build and load; the build plugin cleaning the folder on exit is a guess | Rebuild and confirm `dist/manifest.json` exists right before loading |
| A regex silently stopped working after a scripted edit | Escape sequences (`\b`, `\t`) became control characters | Edit with the editor tools; scan for control characters |
| Test console output missing | Vitest 4 hides it for passing tests | `--reporter=verbose` |

## Live testing

There is no script for this in the repository. The method used, on Windows with branded Chrome 153:

- **Loading.** Branded Chrome ignores `--load-extension`. Start a **throwaway profile** (a fresh `--user-data-dir`, never the real profile) with `--remote-debugging-pipe`, `--remote-debugging-port=<port>`, `--remote-allow-origins=*` and `--enable-unsafe-extension-debugging`, then send the DevTools Protocol command `Extensions.loadUnpacked` with the path to `dist` over the pipe (file descriptors 3 and 4, NUL-delimited JSON). The launching process must stay alive or Chrome exits.
- **Driving.** Attach over the debugging port, navigate to the site, type with `Input.insertText` and key events, click Send.
- **Reading what leaves the browser.** Enable `Fetch` interception for the site's prompt endpoint; on `Fetch.requestPaused` record `request.postData` (the true outgoing body, after CipherLayer rewrote it), then either fail the request so nothing reaches the provider, or continue it. Note that failing the request also stops Gemini from drawing the message bubble.
- **Data.** Use only made-up data such as the two story fixtures.
- **Signed-in sites.** Testing in a real signed-in browser used the Claude in Chrome tool with the same fake data; it leaves the test chat in that account's history.

Kill only processes whose command line contains the scratch profile path; never by process name (your own Chrome is also running).

## Reading extension storage

The service worker sleeps, so open `chrome-extension://<id>/src/popup/index.html` in a tab and run `chrome.storage.local.get(null)` in that page's console. With default settings you should see only `detectionsToday` and `protectionMode` (and no `vault:` keys).
