export interface ExtractedText {
  /**
   * Property path from the parsed body's root to the string value, e.g.
   * ["messages", 0, "content", "parts", 0] for ChatGPT or ["prompt"] for
   * Claude. Numeric segments index into arrays; JS treats array/object
   * index access identically, so one walker (writeBackTexts below) handles
   * every adapter's shape without special-casing arrays vs. objects.
   */
  path: (string | number)[];
  text: string;
}

/**
 * A request body decoded into the structured value `extractUserTexts` walks,
 * plus the way back to the exact wire format it arrived in.
 */
export interface DecodedBody {
  /**
   * What `extractUserTexts` receives, and what `writeBackTexts` mutates in
   * place. `undefined` means the codec recognized the endpoint but not the
   * body's layout — the adapter should then return `[]` from
   * `extractUserTexts` (schema drift, fail closed).
   */
  value: unknown;
  /** Re-encodes `value` — as mutated by writeBackTexts — to the original wire format. */
  serialize: () => string;
}

/**
 * How a provider's raw request text maps to and from a structured value.
 * ChatGPT and Claude send plain JSON; Gemini sends a form-encoded field that
 * wraps a JSON *string* (see gemini.ts), which is why this is pluggable.
 */
export interface BodyCodec {
  /** null = this body isn't a shape the provider's endpoints use — the caller passes it through untouched. */
  decode: (text: string) => DecodedBody | null;
}

export const jsonCodec: BodyCodec = {
  decode(text) {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return null;
    }
    return { value, serialize: () => JSON.stringify(value) };
  }
};

export interface ProviderAdapter {
  id: string;
  /** Hostnames this adapter applies to — must match a manifest.config.ts content_script `matches` entry. */
  hostnames: string[];
  /** Cheap pre-filter on URL path + method, before any body parsing happens. */
  matchesRequest: (path: string, method: string) => boolean;
  /**
   * The narrower question: is this the request that carries the user's prompt?
   * When such a request has a body CipherLayer cannot read, it is BLOCKED rather
   * than sent unchecked. Defaults to `matchesRequest` when omitted; ChatGPT
   * overrides it because its `matchesRequest` deliberately covers every POST
   * under /backend-api/ (file uploads, voice, ...), which must not be blocked.
   */
  isPromptEndpoint?: (path: string, method: string) => boolean;
  /** Body format. Defaults to plain JSON when omitted. */
  codec?: BodyCodec;
  /**
   * Extract candidate user-text spans from the parsed body.
   * null = this specific path/body doesn't carry prompt text at all (a
   *   provider can have `matchesRequest` accept several endpoints where
   *   only some carry text — see Claude's /completion vs /title).
   * [] = the request looked like one that SHOULD carry text but none was
   *   found where expected — treated as a schema-drift signal upstream
   *   (main-world.ts fails closed on this, never silently sends).
   */
  extractUserTexts: (path: string, body: unknown) => ExtractedText[] | null;
}

/**
 * Writes sanitized strings back into the parsed body at the paths
 * `extractUserTexts` recorded. Generic across all adapters — see the
 * `path` doc above for why one implementation covers every shape.
 */
export function writeBackTexts(body: Record<string, unknown>, extracted: ExtractedText[], sanitized: string[]): void {
  extracted.forEach((item, i) => {
    const value = sanitized[i];
    if (value === undefined || item.path.length === 0) return;

    let node: unknown = body;
    for (let j = 0; j < item.path.length - 1; j++) {
      if (typeof node !== "object" || node === null) return;
      node = (node as Record<string | number, unknown>)[item.path[j] as string];
    }
    if (typeof node !== "object" || node === null) return;

    const lastKey = item.path[item.path.length - 1] as string | number;
    (node as Record<string | number, unknown>)[lastKey] = value;
  });
}

/** True if `path`/`method` is the request that carries this provider's prompt. */
export function isPromptRequest(adapter: ProviderAdapter, path: string, method: string): boolean {
  return (adapter.isPromptEndpoint ?? adapter.matchesRequest)(path, method);
}
