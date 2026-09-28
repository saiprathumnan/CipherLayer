import { describe, expect, it } from "vitest";
import { getAdapterForHostname } from "./index";

describe("getAdapterForHostname", () => {
  it("resolves both ChatGPT hostnames to the chatgpt adapter", () => {
    expect(getAdapterForHostname("chatgpt.com")?.id).toBe("chatgpt");
    expect(getAdapterForHostname("chat.openai.com")?.id).toBe("chatgpt");
  });

  it("resolves claude.ai to the claude adapter", () => {
    expect(getAdapterForHostname("claude.ai")?.id).toBe("claude");
  });

  it("resolves gemini.google.com to the gemini adapter", () => {
    expect(getAdapterForHostname("gemini.google.com")?.id).toBe("gemini");
  });

  it("returns null for an arbitrary unrelated hostname", () => {
    expect(getAdapterForHostname("example.com")).toBeNull();
  });
});
