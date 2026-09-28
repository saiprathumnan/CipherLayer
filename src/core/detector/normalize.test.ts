import { describe, expect, it } from "vitest";
import { normalizeForDetection } from "./normalize";

describe("normalizeForDetection", () => {
  it("maps Cyrillic lookalike letters to Latin", () => {
    // Е here is Cyrillic U+0415, not Latin E — the exact adversarial case
    // from CipherLayer.md §48.
    expect(normalizeForDetection("ABCDЕ1234F")).toBe("ABCDE1234F");
  });

  it("maps Greek lookalike letters to Latin", () => {
    expect(normalizeForDetection("ΑBCDE1234F")).toBe("ABCDE1234F");
  });

  it("leaves ordinary ASCII text untouched", () => {
    expect(normalizeForDetection("ABCDE1234F")).toBe("ABCDE1234F");
  });

  it("preserves string length (offset alignment depends on this)", () => {
    const input = "ABCDЕ1234F";
    expect(normalizeForDetection(input).length).toBe(input.length);
  });

  it.each([
    ["Devanagari", "१२३४५६७८९०"],
    ["Bengali", "১২৩৪৫৬৭৮৯০"],
    ["Tamil", "௧௨௩௪௫௬௭௮௯௦"],
    ["Telugu", "౧౨౩౪౫౬౭౮౯౦"],
    ["Arabic-Indic", "١٢٣٤٥٦٧٨٩٠"],
    ["Fullwidth (via NFKC)", "１２３４５６７８９０"]
  ])("folds %s digits to ASCII without shifting offsets", (_script, digits) => {
    expect(normalizeForDetection(digits)).toBe("1234567890");
    expect(normalizeForDetection(digits).length).toBe(digits.length);
  });
});
