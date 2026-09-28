# CipherLayer documentation

This documentation describes what CipherLayer **actually is**, as verified against the repository on 2026-09-24. Where something is planned but not built, it says so. Where something is unknown, it says so.

For the project pitch and quick start, see the [root README](../README.md).

## Where to start

| If you want to… | Read |
|---|---|
| Understand the system | [Architecture overview](architecture/overview.md), then [data flow](architecture/data-flow.md) |
| Know who can attack it and how | [Security model](security/security-model.md), [threat model](security/threat-model.md), [limitations](security/security-limitations.md) |
| See what was tested and the risk ratings | [Security assessment and risk matrix](security/pentest-report.md) |
| Understand the cryptography | [Cryptographic overview](cryptography/cryptographic-overview.md) |
| Know exactly what is detected | [Detector reference](reference/detector-reference.md) |
| Build, run and change it | [Setup](development/setup.md), [development workflow](development/development-workflow.md) |
| Add a site or a data type | [Development workflow](development/development-workflow.md#adding-a-provider) |
| Load it into Chrome and update it | [Deployment](operations/deployment.md) |
| Look something up | [Configuration reference](reference/configuration-reference.md), [glossary](reference/glossary.md) |

## Contents

### Architecture
- [Overview](architecture/overview.md)
- [Component architecture](architecture/component-architecture.md)
- [Data flow](architecture/data-flow.md)
- [Trust boundaries](architecture/trust-boundaries.md)

### Cryptography
- [Cryptographic overview](cryptography/cryptographic-overview.md)
- [Primitives](cryptography/primitives.md)
- [Key management and lifecycle](cryptography/key-management.md)
- [Tokens and the vault: construction and flows](cryptography/vault-and-tokens.md)
- [Cryptographic considerations](cryptography/cryptographic-considerations.md)

### Interfaces
CipherLayer has no network API, command line or SDK. Its internal interfaces:
- [Overview](api/overview.md)
- [Message protocol](api/message-protocol.md) (the private channel and the background messages)
- [Provider adapter interface](api/adapter-interface.md)
- [Library modules](api/library-modules.md)

### Development
- [Setup](development/setup.md)
- [Project structure](development/project-structure.md)
- [Development workflow](development/development-workflow.md)
- [Testing](development/testing.md)
- [Debugging](development/debugging.md)

### Security
- [Security model](security/security-model.md)
- [Threat model](security/threat-model.md)
- [Attack surface](security/attack-surface.md)
- [Security controls](security/security-controls.md)
- [Security limitations](security/security-limitations.md)
- [Vulnerability reporting](security/vulnerability-reporting.md)
- [Security assessment, remediation and risk matrix](security/pentest-report.md)

### Operations
- [Deployment](operations/deployment.md)
- [Logging and monitoring](operations/logging.md)
- [Incident response, backup and recovery](operations/incident-response.md)

### Reference
- [Configuration reference](reference/configuration-reference.md)
- [Detector reference](reference/detector-reference.md)
- [Dependency reference](reference/dependency-reference.md)
- [Official references](reference/official-references.md)
- [Glossary](reference/glossary.md)

### Research
- [Design rationale](research/design-rationale.md)
- [Future work](research/future-work.md)
- [Original design overview](research/original-design-overview.md) (written before the code; a vision, not a description)
- [The full design narrative](../CipherLayer.md) (same status)

### Project records
- [Changelog](changelog.md)
- [Documentation status](documentation-status.md)
- [Documentation audit](documentation-audit.md)

## Implementation status

| Component | State | Notes |
|---|---|---|
| Detector (14 types) | Implemented | [Reference](reference/detector-reference.md) |
| Sanitizer and HMAC tokens | Implemented | [Vault and tokens](cryptography/vault-and-tokens.md) |
| Encrypted vault | Implemented, **off by default** | Only written while reverse mapping is enabled; no user interface to enable it |
| Extension shell (content scripts, worker, popup) | Implemented | [Architecture](architecture/overview.md) |
| ChatGPT, Claude, Gemini adapters | Implemented | [Adapter interface](api/adapter-interface.md) |
| Final outbound scan | Implemented | Blocks if a HIGH-confidence value survives sanitizing |
| On-screen placeholder masking | Implemented | [Data flow](architecture/data-flow.md) |
| Reverse mapping (restore placeholders locally) | Code exists, unused | Nothing sends the lookup message; no setting UI |
| Protection modes, custom rules, audit dashboard | Not implemented | Named in the design document only |
| Clipboard protection, local proxy, Rust engine, CLI, SDK | Not implemented | Named in the design document only |

## Documentation rule

Documentation is updated in the same change as the code. See [development workflow](development/development-workflow.md#documentation-rule).
