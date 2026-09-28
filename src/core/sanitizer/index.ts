import type { Detection } from "../detector/types";
import type { TokenSuffixProvider } from "../tokenizer/types";
import { normalizeValue } from "../tokenizer/normalizeValue";

export interface Replacement {
  type: Detection["type"];
  token: string;
  /** The original matched text — never put this in the sanitized output or send it anywhere external. */
  originalValue: string;
  start: number;
  end: number;
}

export interface SanitizeResult {
  sanitizedText: string;
  replacements: Replacement[];
}

/**
 * Replaces every detected span with a `<TYPE_suffix>` token, changing
 * nothing else — CipherLayer.md §24, prompt integrity: grammar, punctuation,
 * and surrounding context must survive untouched.
 *
 * `detections` MUST be non-overlapping and sorted by `start` — exactly what
 * `detect()` guarantees. `getSuffix` is pluggable (random, HMAC, or a
 * vault-backed lookup-or-create — see vault/index.ts) so this function
 * stays a pure text-transform with no opinion on how tokens are generated
 * or persisted.
 */
export async function sanitize(text: string, detections: Detection[], getSuffix: TokenSuffixProvider): Promise<SanitizeResult> {
  if (detections.length === 0) {
    return { sanitizedText: text, replacements: [] };
  }

  // Validate the whole contract up front, before any token is minted, so a
  // bad input can't leave half a message's worth of vault writes behind.
  let previousEnd = 0;
  for (const detection of detections) {
    if (detection.start < previousEnd) {
      throw new Error("sanitize: detections must be non-overlapping and sorted by start");
    }
    previousEnd = detection.end;
  }

  // Each suffix is a round-trip to the vault (content script → background
  // worker → storage), so minting them one after another made latency grow
  // with every value in the message — and the caller races a timeout. Fire
  // them all at once; identical values (same type + normalized form, e.g.
  // "1234 5678 9012" and "1234-5678-9012") share a single lookup.
  const inFlight = new Map<string, Promise<string>>();
  const suffixes = await Promise.all(
    detections.map((detection) => {
      const normalized = normalizeValue(detection.type, detection.value);
      const key = `${detection.type}\u0000${normalized}`;
      let suffix = inFlight.get(key);
      if (!suffix) {
        suffix = getSuffix(detection.type, normalized, detection.value);
        inFlight.set(key, suffix);
      }
      return suffix;
    })
  );

  const replacements: Replacement[] = [];
  let cursor = 0;
  let out = "";

  for (const [index, detection] of detections.entries()) {
    out += text.slice(cursor, detection.start);

    const token = `<${detection.type}_${suffixes[index]}>`;

    out += token;
    replacements.push({
      type: detection.type,
      token,
      originalValue: detection.value,
      start: detection.start,
      end: detection.end
    });

    cursor = detection.end;
  }

  out += text.slice(cursor);

  return { sanitizedText: out, replacements };
}
