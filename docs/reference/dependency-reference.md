# Dependency reference

Every third-party package the project uses, taken from `package.json` and `package-lock.json` (lockfile version 3). Counts and versions are those in the lockfile on 2026-09-24.

Related: [setup](../development/setup.md), [configuration reference](configuration-reference.md#build-and-tooling-configuration), [security limitations](../security/security-limitations.md#dependencies-and-build), [official references](official-references.md).

## Summary

| | |
|---|---|
| Runtime dependencies | **None declared.** The extension uses the browser's built-in Web Crypto, IndexedDB, `chrome.*` and DOM APIs |
| Direct development dependencies | 7 |
| Locked packages (all levels) | 126, every one marked as a development dependency; 53 of them are optional platform-specific entries of which only the build machine's own are installed |
| Licenses across the lockfile | MIT 108, BSD-2-Clause 7, ISC 4, Apache-2.0 4, BSD-3-Clause 2, 0BSD 1 |
| `npm audit` | 0 vulnerabilities on 2026-09-24 (Node 22.17.0, npm 11.17.0). Run manually; no automation |
| Built output | The current `dist/` has about 46 KB of JavaScript in chunks named after project files. It has no separate third-party chunk and no source maps |

The project itself declares no license (`package.json` has `private: true` and no `license` field; the repository has no license file).

## Direct development dependencies

All seven are **direct** dependencies, declared in `devDependencies`. None is shipped in the extension.

| Package | Declared | Locked | License | Purpose | Where used | Security relevance |
|---|---|---|---|---|---|---|
| `vite` | `^6.4.3` | 6.4.3 | MIT | Bundler and dev server. Node `^18 \|\| ^20 \|\| >=22` | `npm run build` and `npm run dev` (`vite.config.ts`) | Build-time. It produces every file in `dist/`, so a compromised copy could alter the extension. Earlier versions carried advisories that were cleared by upgrading ([assessment F-16](../security/pentest-report.md#4-findings-and-risk-matrix)) |
| `@crxjs/vite-plugin` | `^2.0.0-beta.31` | 2.7.1 | MIT | Turns `manifest.config.ts` into a Chrome MV3 build: content-script loaders, service-worker loader, `web_accessible_resources`. Peer: `vite` | `vite.config.ts` | Build-time. It decides which files are web-accessible (site detection, F-12) and its loader design constrains the hardening options (`use_dynamic_url`). Declared as a beta range |
| `typescript` | `^5.6.3` | 5.9.3 | Apache-2.0 | Type checking (`tsc --noEmit`), strict mode with `noUncheckedIndexedAccess` | `npm run build`, `npm run typecheck` (`tsconfig.json`) | Build-time; checks types only, does not emit the bundle |
| `vitest` | `^4.1.11` | 4.1.11 | MIT | Test runner for `npm test` and `npm run pentest`. Node `^20 \|\| ^22 \|\| >=24` | `vitest.config.ts`, `pentest/vitest.config.ts`, every `*.test.ts` | Test-time only. Earlier versions carried advisories cleared by the upgrade (F-16) |
| `fake-indexeddb` | `^6.2.5` | 6.2.5 | Apache-2.0 | An in-memory IndexedDB for the vault tests. No dependencies | `src/vault/*.test.ts` | Test-time only; it is what lets the key-persistence tests run without a browser |
| `@types/chrome` | `^0.0.287` | 0.0.287 | MIT | TypeScript types for the `chrome.*` extension APIs (depends on `@types/filesystem`, `@types/har-format`) | Compile-time, `src/background`, `src/content`, `src/vault`, `src/popup` | Types only |
| `@types/node` | `^22.9.0` | 22.20.4 | MIT | TypeScript types for Node (depends on `undici-types`) | `vite.config.ts`, `vitest.config.ts`, tests | Types only |

Because the ranges use `^`, `npm install` without a lockfile could pick newer minor versions; use `npm ci` to reproduce the locked set.

## Notable transitive dependencies

**Transitive** (not declared by the project; pulled in by the packages above, from the lockfile's dependency lists). All are development-only.

| Package (locked) | Brought in by | Role | Security relevance |
|---|---|---|---|
| `esbuild` 0.25.12 and its platform binaries | `vite` | Fast transpiler used by Vite | Build-time; native binaries |
| `rollup` 4.63.4 and its platform binaries | `vite` | Bundler used by Vite | Build-time; native binaries |
| `rollup` 2.80.0 | `@crxjs/vite-plugin` | A second, older major version of Rollup present in the lockfile | Build-time |
| `postcss` 8.5.28, `picomatch`, `fdir`, `tinyglobby` | `vite` | CSS processing and file matching | Build-time |
| `rxjs` 7.5.7, `node-html-parser` 7.1.0, `fs-extra` 11.4.1, `acorn-walk`, `magic-string`, `jsesc`, `es-module-lexer` 0.10.5, `@webcomponents/custom-elements` | `@crxjs/vite-plugin` | Manifest and loader generation | Build-time; they shape the generated loader files |
| `chai` 6.2.2, `@vitest/*` 4.1.11, `tinybench`, `tinyexec`, `pathe`, `std-env`, `why-is-node-running`, `es-module-lexer` 2.3.2 | `vitest` | Assertions, runner, snapshot and mock support | Test-time |
| `undici-types` 6.21.0 | `@types/node` | Types only | None |

The complete list is in `package-lock.json` (`npm ls --all` prints it).

## Why these packages were chosen

*Rationale not documented in the current repository.* The only observable facts are their use: `fake-indexeddb` is imported by the vault tests (`src/vault/*.test.ts`), which run in Vitest's Node environment where IndexedDB does not exist; Vite and CRXJS are what `vite.config.ts` and `manifest.config.ts` are written for.

## Risks and maintenance

- **Beta plugin.** `@crxjs/vite-plugin` is declared as `^2.0.0-beta.31`; its loader design (dynamic `import()` of chunks) is the reason the extension needs `web_accessible_resources`, and the reason a per-session address option (`use_dynamic_url`) breaks loading. See [security limitations](../security/security-limitations.md#a-site-can-tell-cipherlayer-is-installed).
- **Build-time only.** A compromised development dependency would affect the built extension. There is no signature, reproducible build or CI ([threat model, T12](../security/threat-model.md)).
- **Update procedure (recommended, manual):** `npm outdated`, update, `npm test`, `npm run typecheck`, `npm run pentest`, `npm audit`, `npm run build`, reload the extension and re-check the build stamp ([deployment](../operations/deployment.md#update)). Record the change in the [changelog](../changelog.md).
- **Automation:** no dependency-update bot, audit job or license check exists.
