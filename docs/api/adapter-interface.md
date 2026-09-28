# Provider adapter interface

A provider adapter tells the interceptors which outgoing requests carry the user's prompt and where the text sits inside them. One adapter exists per supported site. Source: `src/browser/adapters/`.

Related: [component architecture](../architecture/component-architecture.md), [data flow](../architecture/data-flow.md), [development workflow: adding a provider](../development/development-workflow.md#adding-a-provider), [security limitations](../security/security-limitations.md#coverage-gaps).

## The interface (`types.ts`)

```ts
interface ProviderAdapter {
  id: string;
  hostnames: string[];                                   // must match a manifest content_script `matches` entry
  matchesRequest(path: string, method: string): boolean; // cheap pre-filter, before any body work
  isPromptEndpoint?(path: string, method: string): boolean; // the narrower "carries the prompt" test
  codec?: BodyCodec;                                      // defaults to plain JSON
  extractUserTexts(path: string, body: unknown): ExtractedText[] | null;
}

interface ExtractedText { path: (string | number)[]; text: string }   // where the string lives in the decoded body

interface BodyCodec { decode(text: string): DecodedBody | null }
interface DecodedBody { value: unknown; serialize(): string }
```

### Semantics

| Member | Meaning |
|---|---|
| `matchesRequest` | Requests it returns `false` for are forwarded untouched, immediately |
| `isPromptEndpoint` | Used only to decide when an **unreadable body must block**. Defaults to `matchesRequest`. ChatGPT narrows it because its `matchesRequest` covers every POST under `/backend-api/` |
| `codec.decode` | `null` = not a body this provider's endpoints use (sent unchanged). A `DecodedBody` whose `value` is `undefined` = recognized endpoint, unrecognized layout, so the adapter should return `[]` |
| `extractUserTexts` | `null` = not a prompt (sent unchanged). `[]` = looked like one but no text found (**blocked**, `schema-mismatch`). Otherwise the user strings and their paths |
| `serialize` | Puts the (possibly modified) value back into the exact wire format it arrived in |

Helpers exported from `types.ts`: `jsonCodec`, `writeBackTexts(body, extracted, sanitized)` (writes strings at recorded paths; skips paths that no longer resolve), `isPromptRequest(adapter, path, method)`.

## The three adapters

| | ChatGPT (`chatgpt.ts`) | Claude (`claude.ts`) | Gemini (`gemini.ts`) |
|---|---|---|---|
| Hostnames | `chatgpt.com`, `chat.openai.com` | `claude.ai` | `gemini.google.com` |
| Transport | `fetch` | `fetch`, gzip-compressed body | `XMLHttpRequest` |
| Intercepted | Any `POST` under `/backend-api/` | `POST …/chat_conversations/<id>/completion` and `…/title` under `/api/organizations/<id>/` | `POST /_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate` (optionally prefixed `/u/<n>`) |
| Prompt endpoint | `/backend-api/conversation` and `/backend-api/f/conversation` | Both of the above | The one above |
| Body format | JSON | JSON (after gunzip) | Form field `f.req` = URL-encoded JSON `[null, "<JSON string>"]` |
| Where the text is | `messages[].content.parts[]` where `author.role` is `user` | `prompt` (completion), `message_content` (title) | `inner[0][0]` after decoding the string inside the outer array |
| Codec | JSON | JSON | Custom (`f.req`), described below |
| Verification recorded | Live, per the source comment; not re-verified in this documentation pass | Live, per the source comment; not re-verified in this pass | Live on a logged-out page (the [assessment](../security/pentest-report.md#5-live-verification)). One signed-in run in a real browser was also done during development, but the source comment still lists signed-in sends as unverified, and neither was repeated in this pass |

### Claude specifics

Claude sends two requests at once, `completion` and `title`, both carrying the first message. The title request is easy to miss and would leak the first message of every new chat if only `completion` were protected.

### Gemini codec

Body: `f.req=<encodeURIComponent of JSON.stringify([null, INNER])>&` where `INNER` is itself a JSON **string**. Parsed, `INNER` is a positional array: `[[prompt, 0, null, …], ["en-US"], [conversationId, responseId, choiceId, …], "<opaque token>", "<hash>", …]`. Only `INNER[0][0]` is user text.

The codec rewrites only the `f.req` segment; every other `&`-separated segment is left byte for byte (a signed-in request carries other fields). Re-serializing the whole array is only safe if it round-trips exactly, so **before accepting a body the codec serializes it unchanged and requires the result to equal the original text**. If not (an integer beyond 2^53, unusual escapes, different formatting), the body is reported as unrecognized and the request is blocked (`schema-mismatch`) rather than sent subtly altered.

Not verified for Gemini: attachment-only sends, Deep Research, Canvas and other modes. An empty prompt is treated as `schema-mismatch` (blocked).

## Registry (`index.ts`)

`getAdapterForHostname(hostname)` returns the adapter whose `hostnames` contains it, or `null`. The hostname comes from `currentHostname(window)` (`src/content/shared/hostname.ts`), which uses `window.origin` so an `about:blank` frame the page creates on a supported site resolves to that site.

## What is not covered

Only the prompt requests above are intercepted. File uploads, images, voice, and other request types (edit, regenerate, retry, feedback, memory) are not. See [coverage gaps](../security/security-limitations.md#coverage-gaps).

Tests: `chatgpt.test.ts` (8), `claude.test.ts` (10), `gemini.test.ts` (18), `promptEndpoint.test.ts` (6), `types.test.ts` (4), `index.test.ts` (4), plus `src/content/story.gemini.test.ts` and `fullStory.gemini.test.ts`.
