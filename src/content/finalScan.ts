import { detect } from "@core/detector";

/**
 * CipherLayer.md §31 — "never assume the first transformation succeeded."
 * Re-runs detection on text that's already been through sanitize(),
 * independent of whatever replacement bookkeeping that step reported.
 * Only HIGH confidence blocks the send (see detector/types.ts's
 * CONFIDENCE_THRESHOLDS) — MEDIUM/LOW here would mean an ordinary word or
 * token suffix coincidentally matched a looser pattern, and blocking on
 * that would make the extension unusable rather than safer.
 */
export function finalScanFindsResidualSecret(sanitizedTexts: string[]): boolean {
  return sanitizedTexts.some((text) => detect(text).some((d) => d.confidenceLevel === "HIGH"));
}
