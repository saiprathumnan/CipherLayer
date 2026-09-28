import { describe, expect, it } from "vitest";
import { writeBackTexts, type ExtractedText } from "./types";

describe("writeBackTexts", () => {
  it("writes a flat top-level field (Claude's shape)", () => {
    const body: Record<string, unknown> = { prompt: "original text" };
    const extracted: ExtractedText[] = [{ path: ["prompt"], text: "original text" }];
    writeBackTexts(body, extracted, ["sanitized text"]);
    expect(body.prompt).toBe("sanitized text");
  });

  it("writes a deeply nested array path (ChatGPT's shape)", () => {
    const body = { messages: [{ content: { parts: ["hello", "world"] } }] } as Record<string, unknown>;
    const extracted: ExtractedText[] = [
      { path: ["messages", 0, "content", "parts", 0], text: "hello" },
      { path: ["messages", 0, "content", "parts", 1], text: "world" }
    ];
    writeBackTexts(body, extracted, ["HELLO", "WORLD"]);
    expect((body.messages as { content: { parts: string[] } }[])[0]?.content.parts).toEqual(["HELLO", "WORLD"]);
  });

  it("only overwrites the exact indices given, leaving other array entries untouched", () => {
    const body = { messages: [{ content: { parts: ["a", "b", "c"] } }] } as Record<string, unknown>;
    const extracted: ExtractedText[] = [{ path: ["messages", 0, "content", "parts", 1], text: "b" }];
    writeBackTexts(body, extracted, ["B-SANITIZED"]);
    expect((body.messages as { content: { parts: string[] } }[])[0]?.content.parts).toEqual(["a", "B-SANITIZED", "c"]);
  });

  it("silently no-ops on a path that no longer resolves, instead of throwing", () => {
    const body: Record<string, unknown> = { prompt: "x" };
    const extracted: ExtractedText[] = [{ path: ["nonexistent", "nested"], text: "x" }];
    expect(() => writeBackTexts(body, extracted, ["y"])).not.toThrow();
  });
});
