# Documentation status

The state of each documentation area and page, on **2026-09-24**, verified against the working tree of version `0.1.0` (the repository has **no commits**, so there is no commit hash to cite). How the checks were done, and what remains unverified, is in the [documentation audit](documentation-audit.md).

Related: [documentation index](README.md), [changelog](changelog.md), [documentation rule](development/development-workflow.md#documentation-rule).

## What the ratings mean

| Rating | Meaning |
|---|---|
| **Complete** | The page or area covers its subject as it exists in the code, and its paths, identifiers, limits and figures were checked against the source, the built output or a fresh measurement (details in the audit). It may still describe *open problems in the software*; that does not make the documentation incomplete |
| **Partial** | Accurate, but resting on something not re-verified, reconstructed rather than recorded, or listing procedures that were never exercised |
| **Missing** | The documentation does not exist. (None, except where the subject itself does not exist; see below) |
| **Historical** | Kept for reference; does not describe the current software |
| **Not applicable** | The subject does not exist in CipherLayer, so no page was written (see the [audit](documentation-audit.md#layout-differences-from-the-suggested-structure)) |
| *Not yet evaluated* | Inside a page: something no one has examined |

"Complete" is a statement about the **documentation**. It is not a statement that CipherLayer is secure or correct; the [security limitations](security/security-limitations.md) and the [assessment](security/pentest-report.md) list what is open.

## Status by area

| Area | Status | Last Verified | Notes |
|---|---|---|---|
| Architecture | Complete | 2026-09-24 | Four pages; diagrams show only what exists |
| Cryptography | Complete | 2026-09-24 | Describes the code; **no independent review exists**. Whether key bytes can be read from the profile's files was never tested (*Not yet evaluated*) |
| Threat Model | Complete | 2026-09-24 | Assets, actors, assumptions, 14 threats. Ratings are the assessor's judgments, not measurements |
| API | Complete | 2026-09-24 | **No public API, CLI or SDK exists**; the internal interfaces (private channel, worker messages, adapters, library functions) are documented |
| Configuration | Complete | 2026-09-24 | No environment variables, config files or feature flags exist; parameters, constants, storage keys and build settings are listed |
| Testing | Complete | 2026-09-24 | Counts and timings re-run. Coverage is **not measured**; live checks are manual and not in the repository |
| Deployment | Complete | 2026-09-24 | Only unpacked loading exists; production distribution, signing and updates are **not defined** |
| Security limitations | Complete | 2026-09-24 | Includes an unexplained observation and several *Not yet evaluated* areas |
| Security assessment and risk matrix | Partial | 2026-09-24 | Self-assessed. Unit tests, evasion matrix, timings and collisions were re-run; the **live** results were not |
| Vulnerability reporting | Complete | 2026-09-24 | Documents that **no process exists** |
| Logging and monitoring | Complete | 2026-09-24 | Every `console` call in shipped code is listed; no monitoring exists |
| Incident response, backup and recovery | Partial | 2026-09-24 | Procedures are recommendations; none was exercised or automated |
| Reference (configuration, detectors, dependencies, glossary) | Complete | 2026-09-24 | Dependencies are as of the current lockfile and go stale on any change |
| Official references | Partial | 2026-09-24 | Every link answered; whether each document says what is attributed to it was not checked page by page |
| Research (design rationale, future work) | Complete | 2026-09-24 | Rationale is only what the repository records; gaps are stated. Future work is a list, not a roadmap |
| Changelog | Partial | 2026-09-24 | Reconstructed without git history; only dated where a date was recorded |
| Project records (audit, status) | Complete | 2026-09-24 | |

## Pages

| Page | Rating | Last verified | Notes |
|---|---|---|---|
| [README.md](../README.md) | Complete | 2026-09-24 | Pitch, quick start, honest status |
| [docs/README.md](README.md) | Complete | 2026-09-24 | Index and implementation-status table; every page is listed |
| **Architecture** | | | |
| [overview](architecture/overview.md) | Complete | 2026-09-24 | |
| [component architecture](architecture/component-architecture.md) | Complete | 2026-09-24 | |
| [data flow](architecture/data-flow.md) | Complete | 2026-09-24 | |
| [trust boundaries](architecture/trust-boundaries.md) | Complete | 2026-09-24 | |
| **Cryptography** | | | |
| [cryptographic overview](cryptography/cryptographic-overview.md) | Complete | 2026-09-24 | Test counts verified by running the files |
| [primitives](cryptography/primitives.md) | Complete | 2026-09-24 | |
| [key management](cryptography/key-management.md) | Complete | 2026-09-24 | |
| [vault and tokens](cryptography/vault-and-tokens.md) | Complete | 2026-09-24 | Reverse mapping is documented as unreachable |
| [cryptographic considerations](cryptography/cryptographic-considerations.md) | Complete | 2026-09-24 | |
| **Interfaces** | | | |
| [overview](api/overview.md) | Complete | 2026-09-24 | |
| [message protocol](api/message-protocol.md) | Complete | 2026-09-24 | |
| [adapter interface](api/adapter-interface.md) | Complete | 2026-09-24 | Provider request shapes were observed live and can change |
| [library modules](api/library-modules.md) | Complete | 2026-09-24 | |
| **Development** | | | |
| [setup](development/setup.md) | Complete | 2026-09-24 | |
| [project structure](development/project-structure.md) | Complete | 2026-09-24 | |
| [development workflow](development/development-workflow.md) | Complete | 2026-09-24 | |
| [testing](development/testing.md) | Complete | 2026-09-24 | |
| [debugging](development/debugging.md) | Partial | 2026-09-24 | The live-browser procedures come from earlier sessions and were not repeated in this pass |
| **Security** | | | |
| [security model](security/security-model.md) | Complete | 2026-09-24 | |
| [threat model](security/threat-model.md) | Complete | 2026-09-24 | |
| [attack surface](security/attack-surface.md) | Complete | 2026-09-24 | |
| [security controls](security/security-controls.md) | Complete | 2026-09-24 | |
| [security limitations](security/security-limitations.md) | Complete | 2026-09-24 | |
| [vulnerability reporting](security/vulnerability-reporting.md) | Complete | 2026-09-24 | Documents an absence |
| [assessment and risk matrix](security/pentest-report.md) | Partial | 2026-09-24 | Live results not repeated |
| **Operations** | | | |
| [deployment](operations/deployment.md) | Complete | 2026-09-24 | |
| [logging and monitoring](operations/logging.md) | Complete | 2026-09-24 | |
| [incident response, backup, recovery](operations/incident-response.md) | Partial | 2026-09-24 | Recommendations, not exercised |
| **Reference** | | | |
| [configuration reference](reference/configuration-reference.md) | Complete | 2026-09-24 | |
| [detector reference](reference/detector-reference.md) | Complete | 2026-09-24 | 24 examples run against the real detector; accuracy on real messages is *Not yet evaluated* |
| [dependency reference](reference/dependency-reference.md) | Complete | 2026-09-24 | From the lockfile |
| [official references](reference/official-references.md) | Partial | 2026-09-24 | Links reachable; content conformance not checked |
| [glossary](reference/glossary.md) | Complete | 2026-09-24 | |
| **Research** | | | |
| [design rationale](research/design-rationale.md) | Complete | 2026-09-24 | |
| [future work](research/future-work.md) | Complete | 2026-09-24 | |
| [original design overview](research/original-design-overview.md) | Historical | 2026-09-24 | Banner lists differences from the code |
| **Project records** | | | |
| [changelog](changelog.md) | Partial | 2026-09-24 | Reconstructed |
| [documentation audit](documentation-audit.md) | Complete | 2026-09-24 | |
| [documentation status](documentation-status.md) | Complete | 2026-09-24 | This page |
| [`CipherLayer.md`](../CipherLayer.md) | Historical | 2026-09-24 | Design vision, with a banner stating it is not a description of the software |

## Not written on purpose

REST or CLI references, environment variables, a database schema, a benchmark report, a compliance mapping and a system/server architecture page: CipherLayer has none of these things. Where the brief suggested a page that was merged into another, the mapping is in the [audit](documentation-audit.md#layout-differences-from-the-suggested-structure).

## Known gaps

- No automated documentation check (links, anchors, paths) exists in the repository.
- No license and no security contact are defined, so those pages document an absence.
- The items marked **Open** in the [audit findings](documentation-audit.md#findings) are places where the code and the natural expectation differ, or basics that are missing; they are documented, not fixed.
- Some claims are only as current as the last live run (site request shapes, live-browser results).

## Maintenance rule

A change to code, configuration, dependencies, limits or a measured figure updates the affected pages, the [changelog](changelog.md) and, if behavior changed, the [security limitations](security/security-limitations.md) **in the same change**. Before a change is finished: check links and anchors, re-run the tests, and re-run `npm run pentest` if the detector or token derivation changed. Re-rate this page when a rating no longer holds.
