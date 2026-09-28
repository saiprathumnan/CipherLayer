import { describe, expect, it } from "vitest";
import { chatgptAdapter } from "./chatgpt";
import { claudeAdapter } from "./claude";
import { geminiAdapter } from "./gemini";
import { isPromptRequest } from "./types";
import { currentHostname } from "../../content/shared/hostname";

const ORG = "d13305d3-793a-4266-8831-0b347127c027";
const CONVO = "aab959e3-00f2-43f7-a52b-e9164932a1ea";

describe("isPromptRequest — which requests must fail closed on an unreadable body (F-02)", () => {
  it("ChatGPT: only the conversation endpoints, not every POST under /backend-api/ (so uploads and voice still work)", () => {
    expect(chatgptAdapter.matchesRequest("/backend-api/files", "POST")).toBe(true); // intercepted...
    expect(isPromptRequest(chatgptAdapter, "/backend-api/files", "POST")).toBe(false); // ...but never blocked
    expect(isPromptRequest(chatgptAdapter, "/backend-api/transcribe", "POST")).toBe(false);
    expect(isPromptRequest(chatgptAdapter, "/backend-api/f/conversation", "POST")).toBe(true);
    expect(isPromptRequest(chatgptAdapter, "/backend-api/conversation", "POST")).toBe(true);
    expect(isPromptRequest(chatgptAdapter, "/backend-api/conversation", "GET")).toBe(false);
    expect(isPromptRequest(chatgptAdapter, "/backend-api/conversation/123/stream_status", "POST")).toBe(false);
  });

  it("Claude: the completion and title endpoints", () => {
    expect(isPromptRequest(claudeAdapter, `/api/organizations/${ORG}/chat_conversations/${CONVO}/completion`, "POST")).toBe(true);
    expect(isPromptRequest(claudeAdapter, `/api/organizations/${ORG}/chat_conversations/${CONVO}/title`, "POST")).toBe(true);
    expect(isPromptRequest(claudeAdapter, `/api/organizations/${ORG}/experiences/track`, "POST")).toBe(false);
  });

  it("Gemini: StreamGenerate only", () => {
    const path = "/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate";
    expect(isPromptRequest(geminiAdapter, path, "POST")).toBe(true);
    expect(isPromptRequest(geminiAdapter, "/_/BardChatUi/data/batchexecute", "POST")).toBe(false);
  });
});

describe("currentHostname — a frame the page creates on a supported site is that site", () => {
  it("uses the inherited origin inside an about:blank frame, where location.hostname is empty", () => {
    expect(currentHostname({ origin: "https://gemini.google.com", location: { hostname: "" } })).toBe("gemini.google.com");
  });

  it("falls back to location.hostname for an opaque ('null') origin or a missing one", () => {
    expect(currentHostname({ origin: "null", location: { hostname: "" } })).toBe("");
    expect(currentHostname({ location: { hostname: "claude.ai" } })).toBe("claude.ai");
  });

  it("uses the page's own hostname on an ordinary page", () => {
    expect(currentHostname({ origin: "https://chatgpt.com", location: { hostname: "chatgpt.com" } })).toBe("chatgpt.com");
  });
});
