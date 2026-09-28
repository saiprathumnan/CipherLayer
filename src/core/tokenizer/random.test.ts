import { describe, expect, it } from "vitest";
import { randomTokenProvider } from "./random";

describe("randomTokenProvider", () => {
  it("produces a 8-character lowercase hex suffix", async () => {
    const getSuffix = randomTokenProvider();
    const suffix = await getSuffix("PAN", "ABCDE1234F", "ABCDE1234F");
    expect(suffix).toMatch(/^[0-9a-f]{8}$/);
  });

  it("produces different suffixes across calls (not deterministic)", async () => {
    const getSuffix = randomTokenProvider();
    const a = await getSuffix("PAN", "ABCDE1234F", "ABCDE1234F");
    const b = await getSuffix("PAN", "ABCDE1234F", "ABCDE1234F");
    expect(a).not.toBe(b);
  });
});
