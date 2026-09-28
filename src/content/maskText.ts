// Pure text half of "show the sent message the way it was sent" — swaps the
// sensitive values the user typed for the placeholders that actually left the
// browser. No DOM here so it can be unit-tested; ui/maskSent.ts applies it to
// the page.

export interface MaskPair {
  /** The raw value as the user typed it (what the page's own message bubble shows). */
  original: string;
  /** The placeholder that was sent in its place. */
  token: string;
}

/**
 * Anything shorter is too likely to be ordinary page text to risk rewriting on
 * sight. Three characters is enough because a value that starts or ends with a
 * letter or digit is only replaced when it stands ALONE (see patternFor): a
 * 3-digit CVV like 731 is masked in "cvv: 731," but never inside "17312".
 */
const MIN_ORIGINAL_LENGTH = 3;

const WHITESPACE_RUN = /[\s ]+/g;

function escapeRegExp(source: string): string {
  return source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches the value even when the page has re-rendered its spaces — chat UIs
 * routinely turn runs of spaces into non-breaking spaces or collapse them.
 */
function patternFor(original: string): string {
  const body = original
    .split(WHITESPACE_RUN)
    .filter(Boolean)
    .map(escapeRegExp)
    .join("[\\s\\u00a0]+");

  // Don't rewrite a value that is really part of a longer letter/digit run.
  const trimmed = original.trim();
  const before = /^[A-Za-z0-9]/.test(trimmed) ? "(?<![A-Za-z0-9])" : "";
  const after = /[A-Za-z0-9]$/.test(trimmed) ? "(?![A-Za-z0-9])" : "";
  return `${before}(?:${body})${after}`;
}

function normalizeWhitespace(value: string): string {
  return value.replace(WHITESPACE_RUN, " ").trim();
}

/**
 * Builds a function that replaces every known original value in a string with
 * its token, or null if there is nothing to mask. Longer values are tried
 * first so a value that contains a shorter one is never half-replaced, and
 * running the result over text that is already masked changes nothing.
 */
export function buildMasker(pairs: MaskPair[]): ((text: string) => string) | null {
  const tokenByOriginal = new Map<string, string>();
  for (const { original, token } of pairs) {
    const key = normalizeWhitespace(original);
    if (key.length >= MIN_ORIGINAL_LENGTH) tokenByOriginal.set(key, token);
  }
  if (tokenByOriginal.size === 0) return null;

  const longestFirst = [...tokenByOriginal.keys()].sort((a, b) => b.length - a.length);
  const matcher = new RegExp(longestFirst.map(patternFor).join("|"), "g");

  return (text) => text.replace(matcher, (match) => tokenByOriginal.get(normalizeWhitespace(match)) ?? match);
}
