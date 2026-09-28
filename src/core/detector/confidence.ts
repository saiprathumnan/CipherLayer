import type { Signal } from "./types";

// CipherLayer.md §9 worked example: pattern +0.80, context +0.15, checksum
// +0.05 → 1.00. Entropy-only matches (generic secrets with no known
// provider prefix, see index.ts) are inherently less certain than an exact
// pattern match, so they're weighted lower and can only reach MEDIUM, never
// HIGH, without corroborating context.
const SIGNAL_WEIGHTS: Record<Signal, number> = {
  pattern: 0.8,
  entropy: 0.5,
  context: 0.15,
  checksum: 0.05
};

export function computeScore(signals: Signal[]): number {
  const total = signals.reduce((sum, s) => sum + SIGNAL_WEIGHTS[s], 0);
  return Math.min(1, total);
}
