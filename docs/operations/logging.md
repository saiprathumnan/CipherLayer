# Logging and monitoring

Everything CipherLayer writes to logs, and the absence of monitoring.

Related: [debugging](../development/debugging.md), [deployment](deployment.md), [incident response](incident-response.md), [security limitations](../security/security-limitations.md#logging).

## Logging

The only output is the **browser console** of the page (or, for the worker, its own console). Nothing is written to disk by CipherLayer, sent anywhere or kept in storage. There is no log level setting.

| Source | Level | Message | When |
|---|---|---|---|
| `content/isolated-world.ts` | info | `[CipherLayer] content script loaded on <host> (build <stamp>)` | Script start |
| `content/main-world.ts` | info | `[CipherLayer] fetch + XHR interception installed (MAIN world) — provider: <id> (build <stamp>)` | Interception installed |
| `content/main-world.ts` | warn | `[CipherLayer] no adapter for hostname <host> — interception NOT installed` | A host with no adapter |
| `content/isolated-world.ts` | error | `[CipherLayer] could not update the on-screen message — <error>` | Bubble masking threw |
| `content/protectBody.ts` | error | `[CipherLayer] unexpected error while protecting a request — <error>` | Unexpected exception in the pipeline (the send is then blocked) |
| `content/xhrIntercept.ts` | warn | `[CipherLayer] blocked a synchronous XHR to a protected endpoint` | A synchronous XHR to a prompt endpoint |
| `content/xhrIntercept.ts` | error | `[CipherLayer] deferred XHR send failed — <error>` | The real send threw after sanitizing |
| `content/xhrIntercept.ts` | error | `[CipherLayer] protecting an XHR failed; the request was NOT sent — <error>` | The protect hook rejected |

The `info` lines appear at DevTools' default log levels.

## What is never logged

User text, detected values, placeholders' originals, keys and tokens' inputs. Error objects are logged as-is; an engine error message could in principle include a snippet of input (some engines' JSON parse errors do). Both `JSON.parse` calls in shipped code (`src/browser/adapters/gemini.ts`, `src/browser/adapters/types.ts`) sit inside `try`/`catch` blocks that discard the error, so no such leak is known.

## Monitoring

**None.** There are no metrics, no error reporting, no telemetry and no health check. The single indicator is the toolbar popup:

- A static line, "Active on ChatGPT, Claude and Gemini".
- "N values protected today" when the local daily counter is above zero. The counter is stored as `{ date, counts }` in `chrome.storage.local` (`detectionsToday`), resets on the local calendar day, and holds counts per data type only, never values.

A protection failing silently (for example after a rebuild, or a site change) produces no alert. The console lines and the blocked banner are the only signals. See [debugging](../development/debugging.md#is-it-running).

## Audit trail

There is no audit log or dashboard (planned in the design document, not implemented).
