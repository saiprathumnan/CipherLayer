import { describe, expect, it } from "vitest";
import { compressGzip, decompressGzip, looksGzipped } from "./gzip";

describe("looksGzipped", () => {
  it("recognizes the gzip magic bytes", () => {
    expect(looksGzipped(new Uint8Array([0x1f, 0x8b, 0x08, 0x00]))).toBe(true);
  });

  it("rejects plain JSON bytes", () => {
    const bytes = new TextEncoder().encode('{"prompt":"hi"}');
    expect(looksGzipped(bytes)).toBe(false);
  });

  it("rejects a too-short buffer", () => {
    expect(looksGzipped(new Uint8Array([0x1f]))).toBe(false);
  });
});

describe("compressGzip / decompressGzip", () => {
  it("round-trips plain text", async () => {
    const original = '{"prompt":"My PAN is ABCDE1234F."}';
    const compressed = await compressGzip(original);
    expect(looksGzipped(compressed)).toBe(true);
    expect(await decompressGzip(compressed)).toBe(original);
  });

  it("round-trips Unicode text", async () => {
    const original = "साई — sensitive données 🔒";
    const compressed = await compressGzip(original);
    expect(await decompressGzip(compressed)).toBe(original);
  });

  it("round-trips a realistic large JSON payload (Claude's actual body is large due to tool schemas)", async () => {
    const big = JSON.stringify({ prompt: "x".repeat(5000), tools: new Array(50).fill({ name: "t", schema: {} }) });
    const compressed = await compressGzip(big);
    expect(await decompressGzip(compressed)).toBe(big);
  });
});
