// Defends against text that LOOKS different from what a detector expects:
//  - Unicode homoglyphs (CipherLayer.md §48, e.g. "ABCDЕ1234F" with a Cyrillic
//    capital Е U+0415 standing in for Latin E),
//  - native-script digits,
//  - invisible characters (zero-width space/joiner, soft hyphen, bidi marks,
//    control characters) and combining accents, which copy-paste from PDFs and
//    web pages inserts without the user seeing them, and which otherwise split
//    an identifier so no pattern matches it.
//
// Detectors run their patterns against the normalized view but must report
// offsets/values from the ORIGINAL string, since the token that gets shown to
// the user and fed to the sanitizer must be what was actually typed. Because
// stripping characters shifts positions, normalizeWithMap() records, for every
// normalized character, the span of the original text it came from.

const HOMOGLYPHS: Record<string, string> = {
  // Cyrillic → Latin lookalikes (uppercase)
  "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H",
  "О": "O", "Р": "P", "С": "C", "Т": "T", "У": "Y", "Х": "X",
  // Cyrillic → Latin lookalikes (lowercase)
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x",
  // Greek → Latin lookalikes
  "Α": "A", "Β": "B", "Ε": "E", "Ζ": "Z", "Η": "H", "Ι": "I",
  "Κ": "K", "Μ": "M", "Ν": "N", "Ο": "O", "Ρ": "P", "Τ": "T", "Υ": "Y", "Χ": "X"
};

// Native-script decimal digits → ASCII. JS's `\d` (no `u` flag) only matches
// 0-9, so "१२३४ ५६७८ ९०१२" (Devanagari) sails straight past every numeric
// pattern otherwise. Each block is ten consecutive code points starting at
// the listed zero digit; NFKC does NOT fold these to ASCII (only fullwidth /
// mathematical digits fold). All are single UTF-16 units, so the mapping is
// one-to-one and keeps offsets aligned.
const DIGIT_BLOCK_ZEROS = [
  0x0660, // Arabic-Indic
  0x06f0, // Extended Arabic-Indic (Persian/Urdu)
  0x0966, // Devanagari (Hindi, Marathi)
  0x09e6, // Bengali
  0x0a66, // Gurmukhi (Punjabi)
  0x0ae6, // Gujarati
  0x0b66, // Odia
  0x0be6, // Tamil
  0x0c66, // Telugu
  0x0ce6, // Kannada
  0x0d66 // Malayalam
];

function foldNativeDigit(ch: string): string | undefined {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return undefined;
  for (const zero of DIGIT_BLOCK_ZEROS) {
    if (cp >= zero && cp <= zero + 9) return String(cp - zero);
  }
  return undefined;
}

/**
 * Characters that are invisible or purely decorative and must never separate
 * or hide part of an identifier: nonspacing/enclosing marks (combining
 * accents, variation selectors), format characters (zero-width space/joiner,
 * soft hyphen, bidi marks, word joiner, BOM) and control characters.
 */
const IGNORABLE = /[\p{Mn}\p{Me}\p{Cf}\p{Cc}]/u;

export interface NormalizedText {
  /** The normalized text the detectors run their patterns on. */
  text: string;
  /** starts[i] = offset in the ORIGINAL string where the character behind text[i] begins. */
  starts: number[];
  /** ends[i] = offset in the ORIGINAL string just past the character behind text[i]. */
  ends: number[];
}

/**
 * Normalizes for detection while remembering where every character came from.
 *
 * Per code point: decompose compatibility forms (NFKD — folds fullwidth and
 * circled digits, ligatures, etc. to plain characters), drop invisible and
 * combining characters, then fold homoglyphs and native-script digits. A
 * detection over text[s..e) maps back to the original span
 * [starts[s], ends[e - 1]), which automatically includes any invisible
 * characters sitting inside the value.
 *
 * Work is per code point, so it is linear in the input length.
 */
export function normalizeWithMap(input: string): NormalizedText {
  const out: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];

  let offset = 0;
  for (const ch of input) {
    const start = offset;
    const end = offset + ch.length;
    offset = end;

    const cp = ch.codePointAt(0) as number;
    if (cp < 0x80) {
      // ASCII fast path: keep printable characters and ordinary whitespace, drop other controls.
      if ((cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) || cp === 0x7f) continue;
      out.push(ch);
      starts.push(start);
      ends.push(end);
      continue;
    }

    for (const piece of ch.normalize("NFKD")) {
      if (IGNORABLE.test(piece)) continue;
      const folded = HOMOGLYPHS[piece] ?? foldNativeDigit(piece) ?? piece;
      for (let k = 0; k < folded.length; k++) {
        out.push(folded.charAt(k));
        starts.push(start);
        ends.push(end);
      }
    }
  }

  return { text: out.join(""), starts, ends };
}

/**
 * Maps a match [start, end) in the normalized text back to a span of the
 * original string. `end` must be greater than `start`.
 */
export function toOriginalSpan(normalized: NormalizedText, start: number, end: number): { start: number; end: number } {
  return { start: normalized.starts[start] as number, end: normalized.ends[end - 1] as number };
}

/** The normalized text alone (used to canonicalize values before tokenizing). */
export function normalizeForDetection(input: string): string {
  return normalizeWithMap(input).text;
}
