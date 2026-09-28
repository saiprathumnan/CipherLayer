# Deployment

How CipherLayer is built, installed, updated and removed. There is **one** deployment method: building locally and loading the folder into Chrome as an unpacked extension.

Related: [setup](../development/setup.md), [debugging](../development/debugging.md), [logging](logging.md), [incident response](incident-response.md), [configuration reference](../reference/configuration-reference.md).

## Development versus production

| | Development (what exists) | Production |
|---|---|---|
| Distribution | `npm run build`, then **Load unpacked** on `dist/` | **Not defined.** The extension has not been published to the Chrome Web Store or anywhere else |
| Signing and integrity | None | Not implemented (no signing, no reproducible build) |
| Updates | Rebuild, then reload the extension by hand | No update channel exists |
| Review | Self-assessed only | No independent review |

Nothing here should be treated as production-safe. There is no CI, no container and no server component.

## Requirements

Node.js 22 and npm to build; Chrome to run. See [setup](../development/setup.md).

## Build

```text
npm run build     # tsc --noEmit && vite build  -> dist/
```

`dist/` is regenerated in full on every build (asset file names change). If the type check fails, the build stops and `dist/` is unchanged. Output includes `manifest.json`, the content-script loaders and chunks, the service worker loader, the popup, and icons. There are no source maps.

## Install

1. `chrome://extensions` → **Developer mode** on.
2. **Load unpacked** → select `dist`.
3. Open a supported site (`chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com`).

Chrome grants the four host permissions and the `storage` permission declared in the manifest. Nothing else is requested. On first install the service worker writes one default (`protectionMode: "balanced"`, which no code currently reads).

## Configuration and secrets

None. There are no environment variables, no secrets and no configuration file. The two keys are generated inside the browser on first use. See [key management](../cryptography/key-management.md).

## Networking and TLS

The extension makes no network requests. TLS is handled by the browser for the sites' own traffic.

## Storage setup

Automatic. `chrome.storage.local` and IndexedDB in the extension's origin are created on demand. No migration exists; earlier builds' stored data is not migrated (an old-format daily counter is treated as an earlier day and restarted).

## Update

1. Change the source and `npm run build`.
2. **Click the reload arrow on the CipherLayer card**, then refresh open chat tabs.

If you skip the reload, Chrome keeps running the previous build's scripts while the files they load have been replaced, the scripts fail to load, and **protection silently stops** (console: "Failed to fetch dynamically imported module"). Confirm the new build stamp in the console after reloading.

## Rollback

There is no rollback mechanism. The repository has no commits, so there is nothing to check out. To go back, restore an earlier copy of the source (or of a `dist/` you saved), rebuild if needed, and reload the extension. Chrome does not keep prior versions.

## Removal

Remove the extension from `chrome://extensions`. This deletes its `chrome.storage.local` data and its IndexedDB (the keys). Placeholders produced by a later reinstall will differ, because a new HMAC key is generated.

## Monitoring, logging, backup and recovery

- Monitoring: none; the popup's daily count is the only indicator. See [logging](logging.md).
- Backup and recovery: none. See [incident response](incident-response.md#backup-and-recovery).

## Before any real release (not done)

Choose a license; define [vulnerability reporting](../security/vulnerability-reporting.md); decide a signing and distribution route; close or explicitly accept the open items in the [assessment](../security/pentest-report.md), notably coverage gaps (F-17); get an independent review; automate the build and the dependency check.
