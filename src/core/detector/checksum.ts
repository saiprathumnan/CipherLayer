// CipherLayer.md §8.4 — "Where an identifier has a documented validation
// mechanism, CipherLayer can optionally use it. Validation must never be
// required for protection; a failed validation must not mean 'safe.'"
//
// Aadhaar numbers use the Verhoeff algorithm (a UIDAI-documented check
// digit scheme) as their last digit. It's used below ONLY as a confidence
// booster (+0.05, see confidence.ts) — never as a gate. A 12-digit,
// correctly-contextualized candidate that fails Verhoeff is still detected
// and protected; it just doesn't get the checksum bonus.

const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
];

const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
];

const INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

/**
 * Computes the Verhoeff check digit for a digit-string payload. Not needed
 * for detection (validation only needs verhoeffIsValid below) — kept here
 * because it's the natural place for it, and it's what §21's "structured
 * synthetic data" generator (later phase) will use to produce Aadhaar-like
 * numbers that pass the same checksum a real one would.
 */
export function generateVerhoeffCheckDigit(payload: string): number {
  let c = 0;
  const digits = payload.split("").reverse();
  for (let i = 0; i < digits.length; i++) {
    const permRow = P[(i + 1) % 8];
    const digitRow = D[c];
    const digitChar = digits[i];
    if (!permRow || !digitRow || digitChar === undefined) throw new Error("invalid payload");
    const permuted = permRow[Number(digitChar)];
    if (permuted === undefined) throw new Error("invalid payload");
    const next = digitRow[permuted];
    if (next === undefined) throw new Error("invalid payload");
    c = next;
  }
  const inverse = INV[c];
  if (inverse === undefined) throw new Error("unreachable");
  return inverse;
}

/**
 * Luhn (mod 10) checksum, the check digit scheme payment card numbers use.
 * Like Verhoeff above it is only ever a confidence signal or a way to accept an
 * otherwise context-free digit run — a card number that fails Luhn is not
 * "safe", it just isn't confirmed.
 */
export function luhnIsValid(digits: string): boolean {
  if (!/^\d{2,}$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Verhoeff checksum validation over a string of digits (any length ≥ 2). */
export function verhoeffIsValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let c = 0;
  const reversed = digits.split("").reverse();
  for (let i = 0; i < reversed.length; i++) {
    const digitRow = D[c];
    const permRow = P[i % 8];
    if (!digitRow || !permRow) return false;
    const digitChar = reversed[i];
    if (digitChar === undefined) return false;
    const permuted = permRow[Number(digitChar)];
    if (permuted === undefined) return false;
    const next = digitRow[permuted];
    if (next === undefined) return false;
    c = next;
  }
  return c === 0;
}
