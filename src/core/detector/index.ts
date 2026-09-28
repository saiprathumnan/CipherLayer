import { CONTEXT_WINDOW, PATTERNS, API_KEY_CONTEXT_KEYWORDS } from "./patterns";
import { normalizeWithMap, toOriginalSpan, type NormalizedText } from "./normalize";
import { luhnIsValid, verhoeffIsValid } from "./checksum";
import { looksHighEntropy } from "./entropy";
import { computeScore } from "./confidence";
import type { DataType, Detection, Signal } from "./types";
import { scoreToLevel } from "./types";

export type { DataType, Detection, ConfidenceLevel, Signal } from "./types";

interface Candidate {
  type: DataType;
  /** Offsets into the ORIGINAL text (invisible characters inside a value are inside the span). */
  start: number;
  end: number;
  signals: Signal[];
  /**
   * Distance to the nearest context keyword (Infinity = none). Only used as
   * a last tie-break between detectors that claim the same span — see
   * resolveOverlaps.
   */
  contextDistance: number;
}

/**
 * Lowercases without ever changing the string's length. `toLowerCase()` alone
 * can grow a string ("İ" becomes two UTF-16 units), which would silently shift
 * every offset computed against it.
 */
function lowercasePreservingLength(text: string): string {
  let out = "";
  for (const ch of text) {
    const lower = ch.toLowerCase();
    out += lower.length === ch.length ? lower : ch;
  }
  return out;
}

/**
 * Chars between the match and the nearest keyword fully inside the context
 * window, or null if there is none. A keyword AFTER the value counts double:
 * labels normally precede values ("Aadhaar: 1234…"), so "…1234 is my aadhaar"
 * is the weaker attribution.
 *
 * Only the window itself is searched. Searching the whole text made this
 * O(candidates × keywords × text length) — a 494 000-character spreadsheet
 * took 27 s.
 */
function nearestContextDistance(lowerText: string, start: number, end: number, keywords: string[]): number | null {
  const windowStart = Math.max(0, start - CONTEXT_WINDOW);
  const windowEnd = Math.min(lowerText.length, end + CONTEXT_WINDOW);
  const windowText = lowerText.slice(windowStart, windowEnd);
  let best: number | null = null;

  for (const kw of keywords) {
    let from = 0;
    for (;;) {
      const rel = windowText.indexOf(kw, from);
      if (rel === -1) break;
      const idx = windowStart + rel;
      const kwEnd = idx + kw.length;
      const distance = kwEnd <= start ? start - kwEnd : idx >= end ? (idx - end) * 2 : 0;
      if (best === null || distance < best) best = distance;
      from = rel + 1;
    }
  }
  return best;
}

function hasNearbyContext(lowerText: string, start: number, end: number, keywords: string[]): boolean {
  return nearestContextDistance(lowerText, start, end, keywords) !== null;
}

function collectPatternCandidates(normalized: NormalizedText, lowerText: string): Candidate[] {
  const candidates: Candidate[] = [];

  for (const spec of PATTERNS) {
    spec.regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = spec.regex.exec(normalized.text)) !== null) {
      // Zero-length-match guard: never happens with these patterns, but
      // keeps the loop from spinning if a future pattern ever allows one.
      if (match[0].length === 0) {
        spec.regex.lastIndex++;
        continue;
      }

      // A cue-based pattern ("my name is X") matches the cue and the value but
      // only the value — one capture group — is the sensitive part.
      let matched = match[0];
      let matchStart = match.index;
      if (spec.valueGroup !== undefined) {
        const value = match[spec.valueGroup];
        const range = (match as RegExpExecArray & { indices?: ([number, number] | undefined)[] }).indices?.[spec.valueGroup];
        if (!value || !range) continue;
        matched = value;
        matchStart = range[0];
      }

      const { start, end } = toOriginalSpan(normalized, matchStart, matchStart + matched.length);
      const distance = nearestContextDistance(lowerText, start, end, spec.contextKeywords);
      const hasContext = distance !== null;

      const accepted =
        (!spec.validate || spec.validate(matched)) &&
        (!spec.requireContext || hasContext) &&
        (!spec.acceptIf || spec.acceptIf(matched, hasContext));

      if (accepted) {
        const signals: Signal[] = ["pattern"];
        if (hasContext) signals.push("context");

        const digitsOnly = matched.replace(/\D/g, "");
        // Verhoeff is only meaningful for a real-length (12-digit) number;
        // the looser gated pattern also matches 10-digit values.
        if (spec.type === "AADHAAR" && digitsOnly.length === 12 && verhoeffIsValid(digitsOnly)) signals.push("checksum");
        if (spec.type === "CREDIT_CARD" && luhnIsValid(digitsOnly)) signals.push("checksum");

        candidates.push({ type: spec.type, start, end, signals, contextDistance: distance ?? Infinity });
      }
    }
  }

  return candidates;
}

const GENERIC_SECRET_TOKEN = /[A-Za-z0-9_-]{20,}/g;

/** Our own placeholders: <TYPE_xxxxxxxx>, 8-64 hex characters. */
const PLACEHOLDER = /<[A-Z][A-Z_]*_[0-9a-f]{8,64}>/g;

/**
 * Generic API-key fallback (CipherLayer.md §8.3): a long, high-entropy token
 * with no recognized provider prefix. Gated on nearby context ("api key",
 * "token", "secret", ...) — an unprefixed random string with no context is
 * too false-positive-prone (base64 blobs, hashes, IDs) to flag on entropy
 * alone.
 */
function collectEntropyCandidates(normalized: NormalizedText, lowerText: string): Candidate[] {
  const candidates: Candidate[] = [];
  GENERIC_SECRET_TOKEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = GENERIC_SECRET_TOKEN.exec(normalized.text)) !== null) {
    const token = match[0];
    const { start, end } = toOriginalSpan(normalized, match.index, match.index + token.length);

    if (!looksHighEntropy(token)) continue;
    if (!hasNearbyContext(lowerText, start, end, API_KEY_CONTEXT_KEYWORDS)) continue;

    candidates.push({ type: "API_KEY", start, end, signals: ["entropy", "context"], contextDistance: Infinity });
  }
  return candidates;
}

/**
 * Highest score first, then longest span, then nearest context keyword —
 * all "prefer the more specific match" tie-breaks. The last one is what
 * labels "Aadhaar 1234… and phone 98765…" correctly: the phone number is
 * within range of both keywords, but "phone" is right next to it.
 */
function candidateRank(c: Candidate): [number, number, number] {
  return [computeScore(c.signals), c.end - c.start, c.contextDistance];
}

/**
 * Keeps the best-ranked candidates that don't overlap. A coverage array makes
 * each overlap check proportional to the candidate's own length, so the whole
 * pass is linear instead of comparing every candidate with every accepted one.
 */
function resolveOverlaps(candidates: Candidate[], textLength: number, protectedSpans: [number, number][]): Candidate[] {
  const sorted = [...candidates].sort((a, b) => {
    const [scoreA, lenA, distA] = candidateRank(a);
    const [scoreB, lenB, distB] = candidateRank(b);
    // Infinity - Infinity is NaN, so compare distances explicitly.
    const distOrder = distA === distB ? 0 : distA < distB ? -1 : 1;
    return scoreB - scoreA || lenB - lenA || distOrder;
  });

  const taken = new Uint8Array(textLength + 1);
  // A placeholder we already wrote (<PAN_1a2b3c4d>) is never a candidate again,
  // nor is anything overlapping one.
  for (const [start, end] of protectedSpans) taken.fill(1, start, end);
  const accepted: Candidate[] = [];
  for (const candidate of sorted) {
    let overlaps = false;
    for (let i = candidate.start; i < candidate.end; i++) {
      if (taken[i]) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    taken.fill(1, candidate.start, candidate.end);
    accepted.push(candidate);
  }

  return accepted.sort((a, b) => a.start - b.start);
}

/**
 * Detect sensitive-looking spans in `text`. Per CipherLayer.md §7 (the
 * fake-data requirement), this never attempts to decide whether a value is
 * "real" — only whether it resembles a protected type. Every candidate is
 * returned, including LOW confidence ones; deciding what action to take per
 * confidence level is the policy engine's job (later phase), not the
 * detector's.
 */
export function detect(text: string): Detection[] {
  const normalized = normalizeWithMap(text);
  const lowerText = lowercasePreservingLength(text);

  const candidates = [
    ...collectPatternCandidates(normalized, lowerText),
    ...collectEntropyCandidates(normalized, lowerText)
  ];

  const placeholders: [number, number][] = [];
  PLACEHOLDER.lastIndex = 0;
  for (let m = PLACEHOLDER.exec(text); m !== null; m = PLACEHOLDER.exec(text)) placeholders.push([m.index, m.index + m[0].length]);

  return resolveOverlaps(candidates, text.length, placeholders).map((c) => {
    const score = computeScore(c.signals);
    return {
      type: c.type,
      value: text.slice(c.start, c.end),
      start: c.start,
      end: c.end,
      confidenceScore: score,
      confidenceLevel: scoreToLevel(score),
      signals: c.signals
    };
  });
}
