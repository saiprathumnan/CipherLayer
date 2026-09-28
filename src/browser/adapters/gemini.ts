import type { BodyCodec, DecodedBody, ExtractedText, ProviderAdapter } from "./types";

/**
 * Live-verified (see conversation) against a real logged-out gemini.google.com
 * send, first message and a follow-up in the same chat. Gemini does NOT use
 * fetch for this — it is an XMLHttpRequest, which is why main-world.ts also
 * patches XHR:
 *
 *   POST /_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate?bl=...&rt=c
 *   Content-Type: application/x-www-form-urlencoded;charset=UTF-8
 *   f.req=<encodeURIComponent of JSON.stringify([null, INNER])>&
 *
 * where INNER is itself a JSON *string* (JSON inside JSON) which parses to
 *
 *   [ [ "<user prompt>", 0, null, null, null, null, 0 ],
 *     [ "en-US" ],
 *     [ "<conversation id>", "<response id>", "<choice id>", ... ],  // "" x3 on a new chat
 *     "<opaque token>", "<hash>", ... ~100 positional fields ]
 *
 * The prompt is INNER[0][0] and nothing else in the body carries user text.
 * Unlike Claude there is no second "title" request — the marker text appeared
 * in exactly one request across both sends. This is NOT the batchexecute
 * transport that an earlier investigation assumed: that endpoint only carries
 * unrelated RPCs (history, settings, ...).
 *
 * Not verified: signed-in sends (expected to be the same shape plus an `at=`
 * field, which the codec leaves untouched), attachment-only sends, and other
 * modes such as Deep Research or Canvas.
 */
const STREAM_GENERATE_PATH = /^(?:\/u\/\d+)?\/_\/BardChatUi\/data\/assistant\.lamda\.BardFrontendService\/StreamGenerate$/;

const FORM_FIELD = "f.req=";

/**
 * Decodes the `f.req` form field down to INNER (the doubly-JSON-encoded
 * array), leaving every other `&`-separated segment byte-for-byte untouched.
 *
 * Rewriting means re-serializing the whole array, which is only safe if that
 * round-trips losslessly (a >2^53 integer or an unusual escape would not).
 * So before accepting a body, serialize it back UNMODIFIED and require the
 * result to equal the original text; if it doesn't, the body is reported as
 * unrecognized (value: undefined) and the caller fails closed instead of
 * silently sending something subtly altered.
 */
const formReqCodec: BodyCodec = {
  decode(text): DecodedBody {
    const unrecognized: DecodedBody = { value: undefined, serialize: () => text };

    const segments = text.split("&");
    const index = segments.findIndex((segment) => segment.startsWith(FORM_FIELD));
    if (index === -1) return unrecognized;

    let outer: unknown;
    let inner: unknown;
    try {
      const encoded = (segments[index] as string).slice(FORM_FIELD.length);
      // application/x-www-form-urlencoded: '+' is a space, unlike bare percent-encoding.
      outer = JSON.parse(decodeURIComponent(encoded.replace(/\+/g, " ")));
      if (!Array.isArray(outer) || typeof outer[1] !== "string") return unrecognized;
      inner = JSON.parse(outer[1]);
    } catch {
      return unrecognized;
    }
    if (!Array.isArray(inner) || !Array.isArray(outer)) return unrecognized;

    const outerCopy: unknown[] = outer;
    const serialize = (): string => {
      const rewrittenOuter = [...outerCopy];
      rewrittenOuter[1] = JSON.stringify(inner);
      const rewrittenSegments = [...segments];
      rewrittenSegments[index] = FORM_FIELD + encodeURIComponent(JSON.stringify(rewrittenOuter));
      return rewrittenSegments.join("&");
    };

    if (serialize() !== text) return unrecognized;
    return { value: inner, serialize };
  }
};

function extractUserTexts(path: string, body: unknown): ExtractedText[] | null {
  if (!STREAM_GENERATE_PATH.test(path)) return null;
  if (!Array.isArray(body)) return [];

  const message: unknown = body[0];
  if (!Array.isArray(message)) return [];
  const prompt: unknown = message[0];
  if (typeof prompt !== "string" || prompt.length === 0) return [];

  return [{ path: [0, 0], text: prompt }];
}

export const geminiAdapter: ProviderAdapter = {
  id: "gemini",
  hostnames: ["gemini.google.com"],
  matchesRequest: (path, method) => method === "POST" && STREAM_GENERATE_PATH.test(path),
  codec: formReqCodec,
  extractUserTexts
};
