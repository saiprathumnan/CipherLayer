import { describe, expect, it } from "vitest";
import { looksHighEntropy, shannonEntropy } from "./entropy";

describe("shannonEntropy", () => {
  it("is zero for a single repeated character", () => {
    expect(shannonEntropy("aaaaaaaaaa")).toBe(0);
  });

  it("is higher for varied characters than for repetitive ones", () => {
    const repetitive = shannonEntropy("abababababab");
    const varied = shannonEntropy("k7Qm2xVzP9wL");
    expect(varied).toBeGreaterThan(repetitive);
  });
});

describe("looksHighEntropy", () => {
  it("rejects short strings regardless of content", () => {
    expect(looksHighEntropy("k7Qm2xVz")).toBe(false); // 8 chars, below min length
  });

  it("rejects long but low-entropy strings", () => {
    expect(looksHighEntropy("aaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBe(false);
  });

  it("accepts long, high-entropy-looking tokens", () => {
    expect(looksHighEntropy("k7Qm2xVzP9wL4tRb8nYcZ1jH")).toBe(true);
  });
});
