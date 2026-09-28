// Message contract between the MAIN-world interceptor (main-world.ts, runs in
// the page's own JS context so it can see the page's real fetch/XHR) and the
// ISOLATED-world content script (isolated-world.ts, has chrome.* access).
//
// These messages do NOT travel over window.postMessage. window is a broadcast
// medium every script in the page can read and write, so a page script could
// forge an override, answer a sanitize request first, or use the extension as
// a tokenization oracle. Instead the two worlds set up a private MessageChannel
// once, at startup (secureChannel.ts), and everything below flows through a
// port only those two scripts hold.
//
// Even so, every inbound message is validated here — type, shape, size — before
// it is acted on, so a bug or a hostile peer can't push oversized or malformed
// data into detection or the vault.

/** Direction MAIN → ISOLATED. */
export interface SanitizeRequestMsg {
  kind: "sanitize-request";
  id: string;
  texts: string[];
}

/**
 * A send was blocked and needs an explicit user decision before it can
 * proceed — fail closed rather than guess. `reason` distinguishes WHY, so the
 * isolated world can show accurate copy:
 *  - "schema-mismatch": the request looked like a conversation-send but no
 *    user text could be extracted from it at all.
 *  - "sanitize-failed": sanitizing threw or returned something unusable —
 *    typically a vault error, or the extension was reloaded under an open tab.
 *  - "sanitize-timeout": the isolated world never answered in time.
 *  - "final-scan-failed": text WAS sanitized, but re-running detection on the
 *    result still found a HIGH-confidence secret-shaped value.
 *  - "unreadable-body": a prompt request carried a body CipherLayer cannot read
 *    (FormData, URLSearchParams, a plain Blob, a stream), so it could not be checked.
 *  - "input-too-large": the message is bigger than CipherLayer will scan.
 */
export type BlockedReason =
  | "schema-mismatch"
  | "sanitize-failed"
  | "sanitize-timeout"
  | "final-scan-failed"
  | "unreadable-body"
  | "input-too-large";

export const BLOCKED_REASONS: readonly BlockedReason[] = [
  "schema-mismatch",
  "sanitize-failed",
  "sanitize-timeout",
  "final-scan-failed",
  "unreadable-body",
  "input-too-large"
];

export interface BlockedMsg {
  kind: "blocked";
  id: string;
  reason: BlockedReason;
}

/** Direction ISOLATED → MAIN. */
export interface SanitizeResponseMsg {
  kind: "sanitize-response";
  id: string;
  sanitizedTexts: string[];
  protectedCount: number;
}

/**
 * The isolated world tried to sanitize and threw (vault error, "Extension
 * context invalidated" after the extension was reloaded under an open tab,
 * ...). Sent instead of staying silent so the MAIN world can fail closed
 * immediately with an accurate reason, rather than waiting out the full
 * SANITIZE_TIMEOUT_MS. `message` is a diagnostic only — never any user text.
 */
export interface SanitizeErrorMsg {
  kind: "sanitize-error";
  id: string;
  message: string;
}

/** The user clicked "Send unprotected" on a banner. */
export interface UserOverrideMsg {
  kind: "user-override";
  id: string;
}

export type MainToIsolatedMsg = SanitizeRequestMsg | BlockedMsg;
export type IsolatedToMainMsg = SanitizeResponseMsg | SanitizeErrorMsg | UserOverrideMsg;

/** How long the MAIN-world interceptor waits for the isolated world to respond before failing closed. */
export const SANITIZE_TIMEOUT_MS = 3000;

export const LIMITS = {
  /** Most strings one request may carry. */
  MAX_TEXTS: 256,
  /** Most characters, summed over all strings in one request, CipherLayer will scan. */
  MAX_TOTAL_CHARS: 1_000_000,
  MAX_ID_CHARS: 64,
  MAX_ERROR_MESSAGE_CHARS: 200
} as const;

const ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}

function isStringArray(value: unknown, maxItems: number): value is string[] {
  return Array.isArray(value) && value.length <= maxItems && value.every((item) => typeof item === "string");
}

function totalChars(texts: string[]): number {
  let total = 0;
  for (const text of texts) total += text.length;
  return total;
}

/**
 * Validates a message arriving at the ISOLATED world. Returns a clean copy
 * containing only the known fields, or null if anything is wrong (unknown kind,
 * bad id, wrong types, too many strings, too many characters).
 */
export function parseMainToIsolated(data: unknown): MainToIsolatedMsg | null {
  if (!isRecord(data) || !isId(data.id)) return null;

  if (data.kind === "sanitize-request") {
    if (!isStringArray(data.texts, LIMITS.MAX_TEXTS)) return null;
    if (totalChars(data.texts) > LIMITS.MAX_TOTAL_CHARS) return null;
    return { kind: "sanitize-request", id: data.id, texts: data.texts };
  }

  if (data.kind === "blocked") {
    if (typeof data.reason !== "string" || !(BLOCKED_REASONS as readonly string[]).includes(data.reason)) return null;
    return { kind: "blocked", id: data.id, reason: data.reason as BlockedReason };
  }

  return null;
}

/** Validates a message arriving at the MAIN world. Same rules as above. */
export function parseIsolatedToMain(data: unknown): IsolatedToMainMsg | null {
  if (!isRecord(data) || !isId(data.id)) return null;

  if (data.kind === "sanitize-response") {
    if (!isStringArray(data.sanitizedTexts, LIMITS.MAX_TEXTS)) return null;
    if (totalChars(data.sanitizedTexts) > LIMITS.MAX_TOTAL_CHARS * 2) return null; // tokens can be longer than what they replace
    if (typeof data.protectedCount !== "number" || !Number.isInteger(data.protectedCount) || data.protectedCount < 0) return null;
    return { kind: "sanitize-response", id: data.id, sanitizedTexts: data.sanitizedTexts, protectedCount: data.protectedCount };
  }

  if (data.kind === "sanitize-error") {
    const message = typeof data.message === "string" ? data.message.slice(0, LIMITS.MAX_ERROR_MESSAGE_CHARS) : "";
    return { kind: "sanitize-error", id: data.id, message };
  }

  if (data.kind === "user-override") {
    return { kind: "user-override", id: data.id };
  }

  return null;
}
