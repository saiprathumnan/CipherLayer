// CipherLayer.md §8.3 — entropy detection for secrets without a fixed format
// (sk_live_..., ghp_..., raw random tokens).

/** Shannon entropy in bits per character. */
export function shannonEntropy(value: string): number {
  if (value.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const ch of value) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / value.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

const HIGH_ENTROPY_MIN_LENGTH = 20;
const HIGH_ENTROPY_BITS_PER_CHAR = 3.2;

/**
 * Coarse "looks like a random secret" test: long enough, and dense enough
 * in bits/char, that it's unlikely to be an English word or short handle.
 * Deliberately generous — false positives here just mean an extra token,
 * false negatives mean a real secret gets sent in the clear (CipherLayer.md §7).
 */
export function looksHighEntropy(value: string): boolean {
  if (value.length < HIGH_ENTROPY_MIN_LENGTH) return false;
  return shannonEntropy(value) >= HIGH_ENTROPY_BITS_PER_CHAR;
}
