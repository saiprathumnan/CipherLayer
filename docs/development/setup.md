# Setup

How to get the project building and running on a development machine.

Related: [project structure](project-structure.md), [development workflow](development-workflow.md), [testing](testing.md), [debugging](debugging.md), [deployment](../operations/deployment.md), [dependency reference](../reference/dependency-reference.md).

## Requirements

| Requirement | Value used in development | Notes |
|---|---|---|
| Node.js | 22.17.0 | `package.json` declares no `engines` field; earlier or later versions are untested. The tests use Node's built-in Web Crypto, `MessageChannel`, `Blob` and `CompressionStream` |
| npm | 11.17.0 | The lockfile is `lockfileVersion` 3 |
| Google Chrome | 153 | The only browser used. Manifest V3 |
| Operating system | Windows 11 | Not tried on macOS or Linux |
| Git | Present, but the repository has **no commits yet**; every file is untracked |

## Install

```text
npm install
```

Installs seven development dependencies (build and test tooling). There are **no runtime dependencies**; the built extension contains only this project's own code. Versions and licenses: [dependency reference](../reference/dependency-reference.md).

## Scripts (`package.json`)

| Script | Command | What it does |
|---|---|---|
| `npm run build` | `tsc --noEmit && vite build` | Type-checks, then builds the extension into `dist/`. If the type-check fails, nothing is built and `dist/` keeps its previous contents |
| `npm run typecheck` | `tsc --noEmit` | Type-check only |
| `npm test` | `vitest run` | The 528 unit and integration tests; sources under `src/**/*.test.ts` |
| `npm run test:watch` | `vitest` | Watch mode |
| `npm run pentest` | `vitest run --config pentest/vitest.config.ts --reporter=verbose` | Security measurement harness in `pentest/`; prints a report; about 15 s (15.0 s measured on 2026-09-24) |
| `npm run dev` | `vite` | Vite dev server on port 5173 (`strictPort`). Defined in the project; **not exercised while writing this documentation**. Do not expose a dev server to an untrusted network |

## Load the extension in Chrome

1. `npm run build`
2. Open `chrome://extensions`, enable **Developer mode**.
3. **Load unpacked** and select the `dist` folder.
4. Reload the extension card **after every rebuild**, then refresh any open chat tab. Details and pitfalls: [deployment](../operations/deployment.md), [debugging](debugging.md).

## Verify the install

- Open a supported site and DevTools. The console should show `[CipherLayer] content script loaded on <host> (build MMDD-HHMM)` and `[CipherLayer] fetch + XHR interception installed …`. These are `info` level, visible by default.
- Send a message containing a made-up value such as `My PAN is ABCDE1234F`. A `Protected: 1 PAN` toast appears for about 3.5 seconds.
- The toolbar popup shows "Active on ChatGPT, Claude and Gemini" and, after a protection, the day's count.

## Configuration

None is needed. See the [configuration reference](../reference/configuration-reference.md) for the constants and build settings that exist.
