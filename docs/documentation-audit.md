# Documentation audit

A review of the documentation set against the repository, done at the end of the documentation pass on **2026-09-24**. It records what was checked, what was found, what was fixed, and what could **not** be verified. Gaps are listed, not hidden.

Related: [documentation status](documentation-status.md), [changelog](changelog.md), [documentation rule](development/development-workflow.md#documentation-rule).

## Scope and method

| Check | How | Result |
|---|---|---|
| Relative links and heading anchors | One-off script over every Markdown file (42 files, 544 relative links in the final run; heading anchors computed with GitHub's slug rules), re-run after every batch of edits | No broken link or anchor at the end. The first run found 11 problems: 10 were links to pages not yet written, 1 was a wrong anchor |
| Orphan pages | Same script: any page under `docs/` with no inbound link | None. Every page is listed in [docs/README.md](README.md) |
| External URLs | HTTP request to every distinct URL in `docs/` and `README.md` | All returned 200 on 2026-09-24. This shows the address exists, **not** that the page says what the documentation attributes to it |
| File paths in the text | Every backticked path (392 in the final run) checked for existence | All exist, except intentional references to removed, recommended or deliberately not created files (`docs/01-overview.md`, `SECURITY.md`, the never-written documents 03 and 04, the suggested page names in the layout table below, `manifest.json` as a build-output name) |
| Identifiers in the text | Every backticked identifier (316 in the final run) looked up in the source, tests, pentest harness and config | All found, except names that belong elsewhere: `TYPE` (a placeholder), `lockfileVersion` (npm), `NODE_ENV`, `unsupportedDeveloperExtension` (a Chrome reason string), and two made-up sample values |
| Behavior against code | Detector examples were **run** (about 30 inputs); limits, keys, storage names, log messages, message names and formats, manifest fields and dependency data were read from the source, `dist/manifest.json` and `package-lock.json`; the per-file test counts quoted in the pages were verified by running each file | Corrections listed below |
| Measured claims | `npm test`, `npm run typecheck`, `npm audit`, `npm run pentest` re-run | 528 tests in 37 files pass; typecheck clean (exit 0); 0 vulnerabilities; evasion matrix 86 / 0 / 24 of 110; collision medians 4,494 and 47,067; timings as documented |
| Pages re-read against code | Architecture (4), cryptography (5), API (4), development (5), security model, threat model, attack surface, security controls, security limitations, README, the assessment | Statements that can be checked were checked; corrections listed below |

## Lint results

The repository-wide search the brief asks for:

| Item | Result |
|---|---|
| TODO, FIXME, TBD, XXX, HACK | None in docs or source |
| Placeholder text | None. Sample values are made up and marked as such |
| Fake URLs | None. Every external URL was requested (all 200); Chrome match patterns such as `https://claude.ai/*` are patterns, not links |
| Invented APIs | None found. Every backticked identifier exists in the code; the pages state that no HTTP API, CLI or SDK exists |
| Outdated commands | Every `npm` command in the docs was compared with `package.json` scripts or is a standard npm command (`ci`, `audit`, `outdated`, `ls`) |
| Contradictory terminology | Terms are used consistently: page-world script = MAIN world, extension-world script = ISOLATED world, background worker = background service worker (defined in the [glossary](reference/glossary.md)). "Placeholder" and "token" are both used and defined together |
| Obsolete architecture | The old name appears only in the rename note and the folder-name note; the design document is bannered as a vision; the stale overview is bannered as historical |
| Accidental secrets | None. Example values are an AWS-documented example key, `example.com` addresses, `192.168.1.5`, `8.8.8.8` and sample digit strings |
| Unverified security claims | Searched for marketing and absolute wording ("military", "unbreakable", "guarantee", "secure by design", "production-ready" and similar): none used as a claim. Every "verified" statement names its evidence; live-only results say so |
| Control characters and stray tabs | None in `.md`, `.ts`, `.json`, `.css`, `.html` |

## Findings

Severity describes the **documentation** problem: *High* means a reader could be misled about security; *Medium* a reader could be misled about behavior; *Low* wording or navigation. "Recommended action" starts with **Done** when it was carried out in this pass, or **Open** when it was not.

| Finding | Severity | Location | Problem | Recommended action |
|---|---|---|---|---|
| D-01 Stale overview | Medium | `docs/01-overview.md` | Linked to four documents that never existed (detection engine, transformation modes, privacy and compliance, testing strategy) and presented itself as the specification | **Done:** moved to [`research/original-design-overview.md`](research/original-design-overview.md) with a banner listing differences from the code; links point at the design document |
| D-02 Vision read as spec | High | [`CipherLayer.md`](../CipherLayer.md) | A 2,200-line design vision that reads like a description of the product (six-character suffixes, an entries array, protection modes, a CLI) | **Done:** banner added at the top; differences listed [below](#design-document-versus-implementation) |
| D-03 Confidence level misstated | Medium | Detector reference (draft), configuration reference | Said the confidence level "is not used to decide anything"; the final scan blocks on HIGH | **Done:** corrected in both |
| D-04 Unexplained observation missing | Medium | [security limitations](security/security-limitations.md#an-unexplained-observation) | A live observation of two prompt requests where one was expected (never reproduced, cause unknown) existed only in working notes | **Done:** added there and to [future work](research/future-work.md) |
| D-05 Cause stated as fact | Low | [debugging](development/debugging.md) | The cause of a vanished `dist/` folder was inferred, not established | **Done:** reworded |
| D-06 Unverifiable history | Low | [logging](operations/logging.md) | A sentence about an earlier log level could not be verified from the repository | **Done:** removed |
| D-07 Timing figure | Low | [assessment](security/pentest-report.md) (T-02), changelog | "0.19 s" for the 494,000-character paste could not be reproduced exactly (the whole test took 283 ms) | **Done:** both figures stated |
| D-08 Real-looking e-mail | Low | [detector reference](reference/detector-reference.md) | A sample e-mail address looked real | **Done:** replaced by an `example.com` address and re-measured |
| D-09 Wrong anchor | Low | [vault and tokens](cryptography/vault-and-tokens.md) | A link used an anchor that did not exist | **Done:** corrected |
| D-10 Assessment lists docs as stale | Low | [assessment](security/pentest-report.md) (B-06) | Listed the documentation as still stale | **Done:** marked fixed, pointing here |
| D-11 Missing limit | Low | [configuration reference](reference/configuration-reference.md) | Did not list the 2,000,000-character cap on sanitized answers | **Done:** added |
| D-12 "Authenticated" channel | Medium | [architecture overview](architecture/overview.md) | Called the private channel an "authenticated link"; it is private because page scripts never receive the port, not because messages are authenticated | **Done:** reworded |
| D-13 Gemini verification overstated | Medium | [adapter interface](api/adapter-interface.md) | Said Gemini was verified "logged out and signed in, this session"; the source comment lists signed-in sends as unverified and the assessment records only the logged-out run | **Done:** reworded to what is recorded and what was not repeated |
| D-14 Channel-down banner | Low | [data flow](architecture/data-flow.md) | Said a banner always appears when the private channel is down; it appears only if the extension-world script runs | **Done:** both failure states described |
| D-15 Harness duration | Low | [setup](development/setup.md), [testing](development/testing.md), [assessment](security/pentest-report.md) | Said `npm run pentest` takes about 40 s; it took 15.0 s | **Done:** corrected in all three |
| D-16 Timing table and machine | Low | [testing](development/testing.md) | Values came from an earlier run; the machine was "17 GB RAM, CPU not recorded" | **Done:** latest values, run-to-run variation stated, CPU (Core i5-9300H) and RAM (15.8 GiB) recorded |
| D-17 Ignore table stale | Low | [project structure](development/project-structure.md) | Predated the extended `.gitignore` | **Done:** updated |
| D-18 Example placeholders | Low | [README](../README.md) | The example placeholders could be read as what every installation produces | **Done:** note added that suffixes depend on a per-installation key |
| D-19 Imprecise description | Low | [security limitations](security/security-limitations.md#large-pastes) | Said tokens are fetched "one distinct value at a time"; they are sent concurrently, one round trip per distinct value | **Done:** corrected |
| D-20 Tables not in prescribed form | Low | Configuration reference, official references, design rationale, dependency reference, changelog, message protocol, this page, [status](documentation-status.md) | Compared with the brief's required formats, these lacked a parameter table, version and standard columns, structured decision records, security relevance and location columns, a Deprecated heading, per-message authorization and error notes, and the finding and status table layouts | **Done:** each restructured |
| D-21 Manifest comment stale | Low | `manifest.config.ts` | Says the isolated world "owns the vault key later"; the background worker owns the keys | **Open:** recorded in [future work](research/future-work.md#b-problems-found-while-writing-the-documentation); code comment **not** changed in a documentation pass |
| D-22 `protectionMode` unused | Low | `src/background/index.ts` | Stored on install, read by no code | **Open (code):** documented as unused; remove it or implement modes |
| D-23 Reverse mapping unreachable | Low | `src/vault/`, `src/background/index.ts` | `reverseLookup`, the encrypted store and `updateSettings` have no caller outside tests | **Open (code):** documented as unreachable in the index, [vault and tokens](cryptography/vault-and-tokens.md) and the glossary |
| D-24 PAN placeholder consistency | Low | `src/core/tokenizer/normalizeValue.ts` | PAN spellings with `_`, `.` or `/` separators get different placeholders than the unspaced form (measured) | **Open (code):** documented in the [detector reference](reference/detector-reference.md#known-limits); fix by widening the character class and adding a test |
| D-25 Popup versus design | Low | `src/popup/` | The popup shows a total count; the design document says it shows data types | **Open (code):** documented |
| D-26 Repository basics missing | Medium | Repository root | No license, no `SECURITY.md`, no commits, no CI | **Open:** stated in [vulnerability reporting](security/vulnerability-reporting.md), [deployment](operations/deployment.md) and [future work](research/future-work.md#d-project-and-process-gaps) |
| D-27 No automated docs check | Low | Repository | Link, anchor, path and identifier checks were one-off scripts outside the repository | **Open:** add a permanent check ([future work](research/future-work.md#d-project-and-process-gaps)) |

## Design document versus implementation

[`CipherLayer.md`](../CipherLayer.md) describes the intended product. Verified differences, each checked in the source:

| Topic | Design document | Implementation |
|---|---|---|
| Token suffix | `<PAN_a83f2c>`: six hex characters (§4.4); numbered forms such as `<AADHAAR_01>` | Eight hex characters, `<PAN_1a2b3c4d>` |
| Vault layout (§12) | `{ "version": 1, "entries": [ … ] }` with `id`, `type`, `original`, `token`, `created_at` | One `chrome.storage.local` record per value, `vault:TYPE_suffix`, version 2, with a fingerprint; and none at all by default |
| Encryption keys (§13) | Keys from an OS keychain or a user-derived key with a strong KDF | Two non-extractable browser keys generated on first use and kept in the browser's IndexedDB; no keychain, no passphrase, no KDF |
| Reverse mapping | Opt-in setting (§22), MVP feature "Encrypted local mapping" | The setting exists and defaults to off, but nothing can turn it on |
| Confidence policy (§9) | HIGH transforms, MEDIUM transforms or warns by policy, LOW optional warning | Every detection is replaced; the level matters only to the final scan |
| Fail-open for low-risk data (§32) | "Users may configure fail-open behavior" | No configuration; a prompt request that cannot be sanitized is always blocked (the user can release one block with a click) |
| Protection modes (§25) | Relaxed, balanced, strict, paranoid | One behavior; `protectionMode` is stored and unused |
| Transformation modes (§5) | Random token, keyed deterministic token, synthetic replacement, full redaction | Keyed deterministic token only |
| Popup (§40, feature 13) | "Popup showing detected data types" | A total count of protected values for today |
| Browsers (§40) | Chrome and Edge | Chrome only; Edge not evaluated |
| Data types (§10) | A wide catalog including driving licence and database URLs | 14 types; those two are absent |
| Providers | ChatGPT, Claude, Gemini "and other web-based assistants" | The three, on four host names |
| Other features | Clipboard protection (§16), custom rules (§27), developer mode (§28), audit dashboard (§30), local AI (§34), CLI (§45), API (§46), SDK (§47) | None exists |

## Layout differences from the suggested structure

The brief suggests a directory layout and says to create only documents relevant to the project. Where a suggested page would have described something CipherLayer does not have, or would have repeated another page, it was not created or was merged:

| Suggested page | What was done |
|---|---|
| `architecture/system-architecture.md` | Not created: one extension and no servers, so it would repeat [overview](architecture/overview.md) and [component architecture](architecture/component-architecture.md) |
| `architecture/threat-model.md` | One threat model, in [`security/threat-model.md`](security/threat-model.md) |
| `cryptography/key-lifecycle.md`, `encryption-flow.md`, `decryption-flow.md`, `randomness.md` | Merged: lifecycle in [key management](cryptography/key-management.md); encryption and decryption flows in [vault and tokens](cryptography/vault-and-tokens.md); randomness in [primitives](cryptography/primitives.md#randomness) |
| `api/endpoints.md`, `authentication.md`, `errors.md`, `examples.md` | Not created: no endpoints exist. Authentication, errors and examples are in the [overview](api/overview.md) and the [message protocol](api/message-protocol.md) |
| `development/configuration.md` | Placed at [`reference/configuration-reference.md`](reference/configuration-reference.md) |
| `operations/production.md`, `monitoring.md`, `backup-recovery.md` | Merged: production versus development in [deployment](operations/deployment.md); monitoring in [logging](operations/logging.md); backup and recovery in [incident response](operations/incident-response.md#backup-and-recovery) |
| `reference/cli-reference.md`, `environment-variables.md` | Not created: no CLI and no environment variables; stated in the [configuration reference](reference/configuration-reference.md#parameters) |
| `research/cryptographic-design.md`, `security-assumptions.md`, `limitations.md` | Merged into [cryptographic considerations](cryptography/cryptographic-considerations.md), the [threat model](security/threat-model.md#security-assumptions) and [security limitations](security/security-limitations.md) |
| Database schema, benchmark report, compliance mapping, decision-record directory | Not created: the storage keys are in the configuration reference; the only measurements are in [testing](development/testing.md#performance-measurements) and the [assessment](security/pentest-report.md); no compliance claim is made; recorded reasoning is in the [design rationale](research/design-rationale.md) |

## Not verified

- **Every sentence of every page.** The pages listed above were re-read in full, and their **verifiable** statements (numbers, names, limits, message formats, behaviors, per-file test counts) were compared with the code, the test runs and the built manifest. Statements that are judgments (risk ratings), observations of third-party sites, or results of earlier live runs could not be re-checked that way. Residual errors are possible.
- **Live-browser results** (0 raw values on the wire, storage contents, popup text, toast text, closed shadow root) come from earlier live runs recorded in the [assessment](security/pentest-report.md). They were not repeated during this pass.
- **Statements about the sites** (paths, body shapes, the logged-out ChatGPT path) reflect what was observed once and can change without notice.
- **Cryptographic correctness** was not independently reviewed. Standard Web Crypto calls are used; the pages state what the code does, not that it is secure.
- **Real-world detector accuracy** is *Not yet evaluated*.
- **Other operating systems and browsers**: *Not yet evaluated*.

## Re-running the checks

The link, path and identifier checks were run with throwaway scripts that are **not** part of the repository, so there is no automated documentation check. To repeat them: verify every relative link and heading anchor, every backticked path and identifier, re-run `npm test`, `npm run typecheck`, `npm audit` and `npm run pentest`, and re-request the external URLs. A permanent check would be a sensible addition ([future work](research/future-work.md#d-project-and-process-gaps)).
