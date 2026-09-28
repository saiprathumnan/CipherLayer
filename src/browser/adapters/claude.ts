import type { ExtractedText, ProviderAdapter } from "./types";

/**
 * Live-verified (see conversation) against real claude.ai sends. TWO
 * endpoints carry raw user text, not one:
 *
 *   POST /api/organizations/{orgId}/chat_conversations/{conversationId}/completion
 *     { "prompt": "<user text>", "model": ..., "tools": [...], ... }
 *
 *   POST /api/organizations/{orgId}/chat_conversations/{conversationId}/title
 *     { "message_content": "<user text>", "recent_titles": [...] }
 *     Fires separately to auto-generate a conversation title from the
 *     first message. Easy to miss if you only watch /completion — and
 *     missing it means the raw first message of every new conversation
 *     leaks regardless of how well /completion is protected.
 *
 * Unlike ChatGPT's nested messages[].content.parts[] array, both fields
 * here are flat top-level strings — a completely different body shape,
 * which is exactly why this couldn't be guessed from ChatGPT's adapter.
 */
const COMPLETION_PATH = /\/api\/organizations\/[^/]+\/chat_conversations\/[^/]+\/completion$/;
const TITLE_PATH = /\/api\/organizations\/[^/]+\/chat_conversations\/[^/]+\/title$/;

function extractUserTexts(path: string, body: unknown): ExtractedText[] | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;

  if (COMPLETION_PATH.test(path)) {
    if (typeof b.prompt !== "string" || b.prompt.length === 0) return [];
    return [{ path: ["prompt"], text: b.prompt }];
  }

  if (TITLE_PATH.test(path)) {
    if (typeof b.message_content !== "string" || b.message_content.length === 0) return [];
    return [{ path: ["message_content"], text: b.message_content }];
  }

  return null;
}

export const claudeAdapter: ProviderAdapter = {
  id: "claude",
  hostnames: ["claude.ai"],
  matchesRequest: (path, method) => method === "POST" && (COMPLETION_PATH.test(path) || TITLE_PATH.test(path)),
  extractUserTexts
};
