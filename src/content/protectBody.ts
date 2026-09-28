// The transport-independent half of the MAIN-world interceptor: given the
// text of an outgoing request body, decide what actually gets sent. Both the
// fetch wrapper and the XHR wrapper (main-world.ts) call this, so ChatGPT,
// Claude and Gemini all share one fail-closed flow.
//
// Kept free of `window`/MessagePort so it can be unit-tested — everything that
// touches the page is injected through ProtectDeps.

import { jsonCodec, writeBackTexts, type ProviderAdapter } from "@browser/adapters";
import { LIMITS, type BlockedReason } from "./shared/protocol";
import { compressGzip, decompressGzip, looksGzipped } from "./gzip";

/**
 * Why sanitizing didn't produce text — carried through to the blocked banner
 * so the copy matches what actually happened instead of guessing.
 */
export class SanitizeFailure extends Error {
  constructor(readonly reason: "sanitize-timeout" | "sanitize-failed") {
    super(reason);
  }
}

export interface ReadBody {
  text: string;
  wasGzipped: boolean;
  /** What the page handed us, so the rewritten body can be given back in the same form. Defaults to "string". */
  kind?: "string" | "bytes" | "blob";
  blobType?: string;
}

export interface ProtectDeps {
  /** Round-trips texts through the isolated world. Rejects with SanitizeFailure on error/timeout. */
  requestSanitize: (texts: string[]) => Promise<string[]>;
  /** Shows the blocked banner; resolves only once the user explicitly chooses "send unprotected". */
  blockedUntilOverride: (reason: BlockedReason) => Promise<void>;
  /** True if HIGH-confidence residual secrets remain in already-sanitized text. */
  finalScan: (texts: string[]) => boolean;
}

export type BodyReadResult =
  | { status: "absent" }
  | { status: "unreadable" }
  | { status: "readable"; body: ReadBody };

/** Plain text, not binary: no control characters other than tab, newline and carriage return. */
function looksLikeText(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) return false;
  }
  return true;
}

const strictUtf8 = new TextDecoder("utf-8", { fatal: true });

async function readBytes(bytes: Uint8Array<ArrayBuffer>, kind: "bytes" | "blob", blobType?: string): Promise<ReadBody | null> {
  if (looksGzipped(bytes)) return { text: await decompressGzip(bytes), wasGzipped: true, kind, blobType };
  try {
    const text = strictUtf8.decode(bytes);
    return looksLikeText(text) ? { text, wasGzipped: false, kind, blobType } : null;
  } catch {
    return null; // not valid UTF-8 text: a binary payload we don't understand
  }
}

/**
 * Normalizes whatever shape a request body arrives in (string, Uint8Array,
 * ArrayBuffer, Blob) down to text, transparently gunzipping if needed.
 * Returns null for anything else (a ReadableStream, FormData, URLSearchParams,
 * or binary that isn't UTF-8 text) — the caller decides what an unreadable
 * body means (see readBody).
 */
export async function readBodyInit(raw: unknown): Promise<ReadBody | null> {
  if (typeof raw === "string") {
    return { text: raw, wasGzipped: false, kind: "string" };
  }
  if (raw instanceof Uint8Array) {
    return readBytes(raw as Uint8Array<ArrayBuffer>, "bytes");
  }
  if (raw instanceof ArrayBuffer) {
    return readBytes(new Uint8Array(raw), "bytes");
  }
  if (typeof Blob !== "undefined" && raw instanceof Blob) {
    return readBytes(new Uint8Array(await raw.arrayBuffer()), "blob", raw.type);
  }
  return null;
}

/**
 * Like readBodyInit, but distinguishes "there is no body" (nothing to protect)
 * from "there is a body we cannot read" — which, on a prompt endpoint, must
 * never be waved through: it is exactly how a request format change would
 * silently switch protection off.
 */
export async function readBody(raw: unknown): Promise<BodyReadResult> {
  if (raw === null || raw === undefined) return { status: "absent" };
  if (typeof raw === "string" && raw.length === 0) return { status: "absent" };
  if (raw instanceof ArrayBuffer && raw.byteLength === 0) return { status: "absent" };

  const body = await readBodyInit(raw);
  return body ? { status: "readable", body } : { status: "unreadable" };
}

/** Puts rewritten text back into the same form the page supplied it in. */
export async function encodeBody(original: ReadBody, text: string): Promise<string | Uint8Array<ArrayBuffer> | Blob> {
  if (original.wasGzipped) return compressGzip(text);
  if (original.kind === "bytes") return new TextEncoder().encode(text);
  if (original.kind === "blob") return new Blob([text], { type: original.blobType ?? "" });
  return text;
}

function isWellFormedResponse(sanitized: unknown, expected: number): sanitized is string[] {
  return Array.isArray(sanitized) && sanitized.length === expected && sanitized.every((s) => typeof s === "string");
}

/**
 * Returns the body to send in place of `body`, or null meaning "send the
 * original untouched" — either because it isn't a prompt request at all, or
 * because it was blocked and the user chose to override (sanitization never
 * ran, so the original is the only thing there is to send).
 *
 * Never rejects: an unexpected error is treated like any other failure to
 * verify safety — blocked, with the same explicit override — so no exception
 * path can quietly turn into an unprotected send.
 */
export async function protectBody(
  adapter: ProviderAdapter,
  path: string,
  body: ReadBody,
  deps: ProtectDeps
): Promise<ReadBody | null> {
  try {
    const decoded = (adapter.codec ?? jsonCodec).decode(body.text);
    if (decoded === null) return null; // not a body shape this provider's endpoints use — not our target request

    const extracted = adapter.extractUserTexts(path, decoded.value);
    if (extracted === null) return null; // doesn't look like a conversation request — leave it alone

    if (extracted.length === 0) {
      // Looked like a conversation request but no user text was found where
      // we expected it — likely schema drift. Fail closed rather than
      // silently send whatever this is.
      await deps.blockedUntilOverride("schema-mismatch");
      return null;
    }

    const totalChars = extracted.reduce((sum, e) => sum + e.text.length, 0);
    if (extracted.length > LIMITS.MAX_TEXTS || totalChars > LIMITS.MAX_TOTAL_CHARS) {
      // Bigger than CipherLayer will scan (scanning is synchronous on the page's thread).
      await deps.blockedUntilOverride("input-too-large");
      return null;
    }

    let sanitizedTexts: string[];
    try {
      sanitizedTexts = await deps.requestSanitize(extracted.map((e) => e.text));
    } catch (err) {
      // The isolated world errored or didn't respond in time — fail closed
      // rather than guess whether it's safe to send, and say which of the two
      // it was.
      await deps.blockedUntilOverride(err instanceof SanitizeFailure ? err.reason : "sanitize-failed");
      return null;
    }

    if (!isWellFormedResponse(sanitizedTexts, extracted.length)) {
      // A short or malformed answer would leave the missing texts raw when written back.
      await deps.blockedUntilOverride("sanitize-failed");
      return null;
    }

    if (deps.finalScan(sanitizedTexts)) {
      // Sanitization DID run — the user is overriding a paranoid extra check,
      // not choosing to send raw text. Fall through to send the sanitized
      // (if still-flagged) body below, not the untouched original.
      await deps.blockedUntilOverride("final-scan-failed");
    }

    writeBackTexts(decoded.value as Record<string, unknown>, extracted, sanitizedTexts);
    return { ...body, text: decoded.serialize() };
  } catch (err) {
    console.error("[CipherLayer] unexpected error while protecting a request —", err);
    await deps.blockedUntilOverride("sanitize-failed");
    return null;
  }
}
