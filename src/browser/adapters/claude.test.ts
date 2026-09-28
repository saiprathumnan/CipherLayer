import { describe, expect, it } from "vitest";
import { claudeAdapter } from "./claude";

const ORG = "d13305d3-793a-4266-8831-0b347127c027";
const CONVO = "aab959e3-00f2-43f7-a52b-e9164932a1ea";
const COMPLETION_PATH = `/api/organizations/${ORG}/chat_conversations/${CONVO}/completion`;
const TITLE_PATH = `/api/organizations/${ORG}/chat_conversations/${CONVO}/title`;

describe("claudeAdapter.matchesRequest", () => {
  it("matches the completion endpoint", () => {
    expect(claudeAdapter.matchesRequest(COMPLETION_PATH, "POST")).toBe(true);
  });

  it("matches the title endpoint (the easy-to-miss second leak vector)", () => {
    expect(claudeAdapter.matchesRequest(TITLE_PATH, "POST")).toBe(true);
  });

  it("does not match unrelated organization endpoints", () => {
    expect(claudeAdapter.matchesRequest(`/api/organizations/${ORG}/experiences/track`, "POST")).toBe(false);
  });

  it("does not match non-POST requests", () => {
    expect(claudeAdapter.matchesRequest(COMPLETION_PATH, "GET")).toBe(false);
  });
});

describe("claudeAdapter.extractUserTexts — completion", () => {
  it("extracts the flat top-level prompt field", () => {
    const body = { prompt: "My PAN is ABCDE1234F.", model: "claude-opus-5-5", tools: [] };
    expect(claudeAdapter.extractUserTexts(COMPLETION_PATH, body)).toEqual([
      { path: ["prompt"], text: "My PAN is ABCDE1234F." }
    ]);
  });

  it("returns [] (schema-drift signal) when prompt is missing or not a string", () => {
    expect(claudeAdapter.extractUserTexts(COMPLETION_PATH, { model: "x" })).toEqual([]);
    expect(claudeAdapter.extractUserTexts(COMPLETION_PATH, { prompt: 12345 })).toEqual([]);
    expect(claudeAdapter.extractUserTexts(COMPLETION_PATH, { prompt: "" })).toEqual([]);
  });
});

describe("claudeAdapter.extractUserTexts — title", () => {
  it("extracts message_content, a completely different field name than /completion", () => {
    const body = { message_content: "My PAN is ABCDE1234F.", recent_titles: [] };
    expect(claudeAdapter.extractUserTexts(TITLE_PATH, body)).toEqual([
      { path: ["message_content"], text: "My PAN is ABCDE1234F." }
    ]);
  });

  it("returns [] when message_content is missing", () => {
    expect(claudeAdapter.extractUserTexts(TITLE_PATH, { recent_titles: [] })).toEqual([]);
  });
});

describe("claudeAdapter.extractUserTexts — unrecognized path", () => {
  it("returns null for a path matchesRequest wouldn't have accepted in the first place", () => {
    expect(claudeAdapter.extractUserTexts("/api/organizations/x/experiences/track", { foo: "bar" })).toBeNull();
  });

  it("returns null for a non-object body", () => {
    expect(claudeAdapter.extractUserTexts(COMPLETION_PATH, "not an object")).toBeNull();
    expect(claudeAdapter.extractUserTexts(COMPLETION_PATH, null)).toBeNull();
  });
});
