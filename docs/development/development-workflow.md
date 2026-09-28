# Development workflow

The everyday loop, and the steps for the changes people are most likely to make.

Related: [setup](setup.md), [testing](testing.md), [debugging](debugging.md), [project structure](project-structure.md), [adapter interface](../api/adapter-interface.md), [detector reference](../reference/detector-reference.md).

## The loop

1. Change code and its tests.
2. `npm run typecheck` and `npm test` (both fast; the whole suite runs in a few seconds).
3. For anything that touches the detector, `npm run pentest` and compare with the [assessment](../security/pentest-report.md).
4. `npm run build`.
5. In `chrome://extensions`, click reload on CipherLayer, then refresh the chat tab. **Skipping this step leaves Chrome running the previous build's files, which no longer exist, and protection silently stops** (the console shows "Failed to fetch dynamically imported module").
6. Check the console for the new build stamp, then try a made-up value.
7. Update the documentation in the same change ([documentation rule](#documentation-rule)).

## Coding conventions (as found in the code)

- TypeScript strict mode, plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `isolatedModules` (`tsconfig.json`).
- `src/core` stays free of browser APIs so it runs under Node in tests.
- The page-world script never imports the vault, `chrome.storage` or `chrome.runtime`.
- Sensitive values (`Replacement.originalValue`, raw text) are never logged.
- Fail closed: an unexpected condition blocks the send; it never falls back to sending raw text.
- **When editing regexes or escape sequences through a shell or script, check the result.** A shell-escaping slip once turned `\b` and `\t` into literal backspace and tab characters in a pattern and silently disabled a guard. Use the editor tools, and scan for control characters (the [audit](../documentation-audit.md) records the scan).

## Adding a provider

1. Observe the real prompt request on the site (DevTools Network tab): method, path, body format, and where the user text sits. Also check for **a second request that carries the same text** (Claude's `title`). Use made-up data.
2. Add `src/browser/adapters/<name>.ts` implementing `ProviderAdapter` ([interface](../api/adapter-interface.md)). If the body is not plain JSON, write a `BodyCodec`; make its `decode` verify that unmodified re-serialization reproduces the original text, and return a `DecodedBody` with `value: undefined` (not `null`) for a recognized endpoint with an unrecognized layout, so it fails closed.
3. Set `isPromptEndpoint` if `matchesRequest` is broader than the prompt request.
4. Register it in `src/browser/adapters/index.ts`.
5. Add the host to `SUPPORTED_HOSTS` in `manifest.config.ts`.
6. Tests: match and non-match paths, extraction, malformed bodies (returns `[]`), round trip of a real captured body with secrets shortened, and a story test through `protectBody`.
7. Verify live with fake data and a request guard that records the outgoing body.
8. Update the [adapter interface](../api/adapter-interface.md), README supported sites, [threat model](../security/threat-model.md) (new host permission), [configuration reference](../reference/configuration-reference.md), [changelog](../changelog.md).

## Adding a data type

1. Add the name to `DATA_TYPES` in `src/core/detector/types.ts`.
2. Add pattern(s) to `src/core/detector/patterns.ts`. Bound every quantifier; a pattern that can backtrack over the same text twice will be caught by the timing harness. Prefer a fixed shape; if there is none, use cues (`valueGroup`) and add stopwords and closing-punctuation handling.
3. Add a case to `normalizeValue` in `src/core/tokenizer/normalizeValue.ts` (the switch is exhaustive, so the compiler will tell you).
4. Tests: positives with the exact expected value, negatives (ordinary text that must not match), a placeholder-is-not-re-detected case, and add the value to `FULL_STORY` in `src/core/sanitizer/story.fixture.ts` (update `fullStory.test.ts` counts).
5. Add cases to `pentest/detector-evasion.test.ts` and, for any new pattern, an adversarial family to `pentest/detector-dos.test.ts`.
6. Update the [detector reference](../reference/detector-reference.md).

## Changing cryptography or storage

Read [cryptographic considerations](../cryptography/cryptographic-considerations.md) first. A change here also requires updating the cryptography docs, [key management](../cryptography/key-management.md), the [threat model](../security/threat-model.md), [security limitations](../security/security-limitations.md), the [design rationale](../research/design-rationale.md), tests, and the references.

## Documentation rule

Documentation is part of the change:

| Change | Update |
|---|---|
| New feature | README, architecture, API/interface docs, configuration reference, security model, tests, references |
| Cryptographic change | Cryptography docs, key management, threat model, security assumptions and limitations, design rationale, tests, references |
| Interface change | Message protocol or adapter interface, examples, error notes, README if user-facing |
| Configuration change | Configuration reference, deployment, examples |
| Any change | [Changelog](../changelog.md), and re-verify the affected rows of [documentation status](../documentation-status.md) |

## Version control

The repository has no commits yet. When commits begin, keep documentation and code changes together.
