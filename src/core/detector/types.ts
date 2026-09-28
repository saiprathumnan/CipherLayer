// MVP v0.1 detector set (CipherLayer.md §40), plus BANK_ACCOUNT from §10 and
// CREDIT_CARD, SSN, PASSPORT, UPI_ID, IP_ADDRESS, PASSWORD, PERSON_NAME and
// ADDRESS. The last three (and PASSWORD/PASSPORT to a lesser degree) are
// detected from CUES — a label or phrase like "my name is", "password:",
// "address:", "passport" — because free text has no fixed shape; a bare name or
// address with no cue is not detected. DRIVING_LICENSE, DATABASE_URL and the
// rest of the §10 catalog are not implemented. JWTs and PEM private keys are
// reported as API_KEY. This union grows;
// nothing else about the pipeline needs to change to add a type except
// normalizeValue (tokenizer) and, if it has one, a pattern in patterns.ts.
export const DATA_TYPES = [
  "AADHAAR",
  "PAN",
  "PHONE",
  "EMAIL",
  "API_KEY",
  "BANK_ACCOUNT",
  "CREDIT_CARD",
  "SSN",
  "PASSPORT",
  "UPI_ID",
  "IP_ADDRESS",
  "PASSWORD",
  "PERSON_NAME",
  "ADDRESS"
] as const;
export type DataType = (typeof DATA_TYPES)[number];

export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW";

export type Signal = "pattern" | "context" | "checksum" | "entropy";

export interface Detection {
  type: DataType;
  /** The exact substring matched, from the original (un-normalized) text. */
  value: string;
  /** Offsets into the original input string. */
  start: number;
  end: number;
  confidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  signals: Signal[];
}

// CipherLayer.md §9: HIGH → auto-transform, MEDIUM → transform-or-warn by
// policy, LOW → optional warning. Thresholds live here, once, so the policy
// engine (later phase) and the detector agree on what "HIGH" means.
export const CONFIDENCE_THRESHOLDS = {
  HIGH: 0.8,
  MEDIUM: 0.5
} as const;

export function scoreToLevel(score: number): ConfidenceLevel {
  if (score >= CONFIDENCE_THRESHOLDS.HIGH) return "HIGH";
  if (score >= CONFIDENCE_THRESHOLDS.MEDIUM) return "MEDIUM";
  return "LOW";
}
