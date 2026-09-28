# Project structure

Every directory and its purpose, verified against the repository on 2026-09-24. Tests live next to the code they test (`*.test.ts`).

Related: [component architecture](../architecture/component-architecture.md), [setup](setup.md), [testing](testing.md).

```text
.
├── README.md                     Project entry point
├── CipherLayer.md                Original design narrative (a vision, not the implementation)
├── package.json                  Scripts and 7 dev dependencies; "private": true
├── package-lock.json             Locked dependency tree (126 packages)
├── tsconfig.json                 Strict TypeScript; path aliases @core @vault @browser
├── vite.config.ts                Build (Vite + CRXJS); defines __CL_BUILD__
├── vitest.config.ts              Test config (node environment, src/**/*.test.ts)
├── manifest.config.ts            The extension manifest, as code
├── public/icons/                 icon16/48/128.png (plain purple squares)
├── src/
│   ├── build-info.d.ts           Declares the __CL_BUILD__ constant
│   ├── core/                     Pure logic, no browser APIs
│   │   ├── detector/             patterns, normalize, checksum, entropy, confidence, types, index
│   │   ├── sanitizer/            sanitize() and the two story fixtures
│   │   └── tokenizer/            hmac, random, normalizeValue, types
│   ├── vault/                    keys, crypto, store, settings, index; testUtils/fakeChromeStorage
│   ├── browser/adapters/         chatgpt, claude, gemini, index, types
│   ├── content/                  Interceptors, private channel, UI, bubble masking
│   │   ├── main-world.ts         Page-world entry point
│   │   ├── isolated-world.ts     Extension-world entry point
│   │   ├── protectBody.ts        Shared fail-closed pipeline
│   │   ├── xhrIntercept.ts       XMLHttpRequest deferral
│   │   ├── mainBridge.ts         Page-world side of the private channel
│   │   ├── isolatedServer.ts     Extension-world side of the private channel
│   │   ├── vaultTokenProvider.ts Token requests to the worker
│   │   ├── gzip.ts, finalScan.ts, maskText.ts
│   │   ├── shared/               protocol, secureChannel, hostname
│   │   └── ui/                   overlay (toast, banner), maskSent (bubble masking)
│   ├── background/               index (service worker), validate, stats
│   └── popup/                    index.html, index.css, index.ts
├── pentest/                      Security measurement harness (NOT part of npm test)
│   ├── vitest.config.ts
│   ├── detector-evasion.test.ts
│   ├── detector-dos.test.ts
│   └── token-collision.test.ts
└── docs/                         This documentation
```

## Generated and ignored (not source)

| Path | What | Ignored by git |
|---|---|---|
| `dist/` | Build output that Chrome loads. **Replaced on every build**, including asset file names, which is why the extension must be reloaded after a build | Yes (`.gitignore`) |
| `node_modules/` | Installed dependencies | Yes |
| `.vite/`, `*.tsbuildinfo` | Vite cache, TypeScript build info | Yes |
| `.env`, `.env.*`, `*.pem`, `*.crx`, `*.key` | Secret-like and signing files (none exist today) | Yes |
| `*.log`, `npm-debug.log*`, `coverage/` | Logs and test output | Yes |
| `*.local`, `.vscode/`, `.idea/`, `.DS_Store`, `Thumbs.db` | Local and editor files | Yes |

Not present in the repository: CI configuration, a Dockerfile, a LICENSE, a SECURITY or CONTRIBUTING file, ESLint or Prettier configuration, source maps.

## Naming notes

- The design document and some code comments refer to sections as `§NN`; those are section numbers in `CipherLayer.md`.
- The working directory is still named `veilforge` (the project's earlier name). Nothing in the code depends on the directory name.
