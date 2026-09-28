import { describe, expect, it } from "vitest";
import { chatgptAdapter } from "./chatgpt";

const SEND_PATH = "/backend-api/f/conversation"; // live-verified path, see conversation

function conversationBody(userPart: string) {
  return {
    action: "next",
    messages: [
      {
        id: "msg-1",
        author: { role: "user" },
        content: { content_type: "text", parts: [userPart] }
      }
    ],
    model: "gpt-5",
    conversation_id: null
  };
}

describe("chatgptAdapter.matchesRequest", () => {
  it("matches any POST under /backend-api/, not just the exact classic path", () => {
    expect(chatgptAdapter.matchesRequest(SEND_PATH, "POST")).toBe(true);
    expect(chatgptAdapter.matchesRequest("/backend-api/conversation", "POST")).toBe(true);
  });

  it("does not match non-POST or paths outside /backend-api/", () => {
    expect(chatgptAdapter.matchesRequest(SEND_PATH, "GET")).toBe(false);
    expect(chatgptAdapter.matchesRequest("/api/other", "POST")).toBe(false);
  });
});

describe("chatgptAdapter.extractUserTexts", () => {
  it("returns null for a body with no messages field at all", () => {
    expect(chatgptAdapter.extractUserTexts(SEND_PATH, { foo: "bar" })).toBeNull();
    expect(chatgptAdapter.extractUserTexts(SEND_PATH, "just a string")).toBeNull();
    expect(chatgptAdapter.extractUserTexts(SEND_PATH, null)).toBeNull();
  });

  it("returns null for an empty messages array", () => {
    expect(chatgptAdapter.extractUserTexts(SEND_PATH, { messages: [] })).toBeNull();
  });

  it("extracts the user message text from the well-known shape", () => {
    const body = conversationBody("My PAN is ABCDE1234F.");
    const extracted = chatgptAdapter.extractUserTexts(SEND_PATH, body);
    expect(extracted).toEqual([{ path: ["messages", 0, "content", "parts", 0], text: "My PAN is ABCDE1234F." }]);
  });

  it("ignores non-user messages (e.g. system/assistant)", () => {
    const body = {
      messages: [
        { author: { role: "system" }, content: { content_type: "text", parts: ["system prompt"] } },
        { author: { role: "user" }, content: { content_type: "text", parts: ["hello"] } }
      ]
    };
    expect(chatgptAdapter.extractUserTexts(SEND_PATH, body)).toEqual([
      { path: ["messages", 1, "content", "parts", 0], text: "hello" }
    ]);
  });

  it("returns an empty array (not null) when messages exists but the shape inside has drifted", () => {
    const body = { messages: [{ author: { role: "user" }, content: { text: "no parts array here" } }] };
    expect(chatgptAdapter.extractUserTexts(SEND_PATH, body)).toEqual([]);
  });

  it("skips empty-string and non-string parts without crashing", () => {
    const body = {
      messages: [{ author: { role: "user" }, content: { parts: ["", 42, null, "real text"] } }]
    };
    expect(chatgptAdapter.extractUserTexts(SEND_PATH, body)).toEqual([
      { path: ["messages", 0, "content", "parts", 3], text: "real text" }
    ]);
  });
});
