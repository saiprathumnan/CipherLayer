import type { ExtractedText, ProviderAdapter } from "./types";

const BACKEND_API_PREFIX = "/backend-api/";

/**
 * Live-verified (see conversation) against a real chatgpt.com send:
 *   POST /backend-api/f/conversation
 *   { "action": "next", "messages": [{ "author": { "role": "user" },
 *     "content": { "content_type": "text", "parts": ["<user text>"] } }], ... }
 * The endpoint path itself turned out to be /backend-api/f/conversation,
 * not the historically-assumed /backend-api/conversation — matchesRequest
 * uses a prefix check specifically so that detail didn't matter.
 */
function extractUserTexts(_path: string, body: unknown): ExtractedText[] | null {
  if (typeof body !== "object" || body === null) return null;
  const messages = (body as Record<string, unknown>).messages;
  if (!Array.isArray(messages) || messages.length === 0) return null;

  const found: ExtractedText[] = [];
  messages.forEach((message: unknown, messageIndex: number) => {
    if (typeof message !== "object" || message === null) return;
    const author = (message as Record<string, unknown>).author;
    const role = typeof author === "object" && author !== null ? (author as Record<string, unknown>).role : undefined;
    if (role !== "user") return;

    const content = (message as Record<string, unknown>).content;
    const parts = typeof content === "object" && content !== null ? (content as Record<string, unknown>).parts : undefined;
    if (!Array.isArray(parts)) return;

    parts.forEach((part: unknown, partIndex: number) => {
      if (typeof part === "string" && part.length > 0) {
        found.push({ path: ["messages", messageIndex, "content", "parts", partIndex], text: part });
      }
    });
  });

  return found;
}

// The two paths that carry a prompt: the current /backend-api/f/conversation
// (live-verified) and the historical /backend-api/conversation.
const PROMPT_PATH = /^\/backend-api\/(?:f\/)?conversation$/;

export const chatgptAdapter: ProviderAdapter = {
  id: "chatgpt",
  hostnames: ["chatgpt.com", "chat.openai.com"],
  matchesRequest: (path, method) => method === "POST" && path.startsWith(BACKEND_API_PREFIX),
  isPromptEndpoint: (path, method) => method === "POST" && PROMPT_PATH.test(path),
  extractUserTexts
};
