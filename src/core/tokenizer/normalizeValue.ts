import type { DataType } from "../detector/types";
import { normalizeForDetection } from "../detector/normalize";

/**
 * Canonicalizes a detected value before it's used as HMAC/lookup input, so
 * that formatting differences that don't change the underlying identifier
 * (spacing, hyphenation, case) still produce the SAME token — required for
 * CipherLayer.md §19 cross-conversation consistency to hold even when the
 * same PAN/Aadhaar/phone/account is typed with different spacing in two
 * messages.
 *
 * The identifier types also go through the detector's script folding
 * (native-script digits → ASCII, Cyrillic/Greek lookalike letters → Latin):
 * the detector already treats "१२३४ ५६७८ ९०१२" and "ABCDЕ1234F" as the same
 * identifier as their ASCII forms, so they must not mint a different token.
 * EMAIL and API_KEY are excluded — for those a lookalike character is a
 * genuinely different value, not a spelling of the same one.
 *
 * API_KEY is deliberately left untouched: secrets are compared byte-for-byte,
 * never case-folded or despaced.
 */
export function normalizeValue(type: DataType, value: string): string {
  switch (type) {
    case "PAN":
      return normalizeForDetection(value).replace(/[\s-]/g, "").toUpperCase();
    case "AADHAAR":
    case "BANK_ACCOUNT":
    case "CREDIT_CARD":
      return normalizeForDetection(value).replace(/[\s.-]/g, "");
    case "PHONE":
      return normalizeForDetection(value).replace(/[\s-]/g, "").replace(/^(\+91|0)/, "");
    case "EMAIL":
      // Invisible characters are formatting, not part of the address; a lookalike letter still is.
      return value.replace(/[\p{Mn}\p{Me}\p{Cf}\p{Cc}]/gu, "").trim().toLowerCase();
    case "API_KEY":
    case "PASSWORD":
      // Secrets are compared byte-for-byte, never case-folded or despaced.
      return value;
    case "SSN":
      return normalizeForDetection(value).replace(/\D/g, "");
    case "PASSPORT":
      return normalizeForDetection(value).replace(/[\s-]/g, "").toUpperCase();
    case "UPI_ID":
    case "IP_ADDRESS":
      return value.replace(/[\p{Mn}\p{Me}\p{Cf}\p{Cc}]/gu, "").trim().toLowerCase();
    case "PERSON_NAME":
      // "Rahul Verma", "rahul  verma" and "RAHUL VERMA" are one person.
      return normalizeForDetection(value).toLowerCase().replace(/[.'’-]/g, "").replace(/\s+/g, " ").trim();
    case "ADDRESS":
      return normalizeForDetection(value).toLowerCase().replace(/[,.]/g, " ").replace(/\s+/g, " ").trim();
  }
}
