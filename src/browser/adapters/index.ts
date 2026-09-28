import { chatgptAdapter } from "./chatgpt";
import { claudeAdapter } from "./claude";
import { geminiAdapter } from "./gemini";
import type { ProviderAdapter } from "./types";

export type { BodyCodec, DecodedBody, ExtractedText, ProviderAdapter } from "./types";
export { isPromptRequest, jsonCodec, writeBackTexts } from "./types";

// Gemini's prompt travels over XHR (not fetch) as a form-encoded field that
// wraps a JSON string, addressed by position rather than by field name — see
// gemini.ts for the live-verified shape. ChatGPT and Claude are plain-JSON
// fetch; the interceptor in main-world.ts covers both transports.
const ADAPTERS: ProviderAdapter[] = [chatgptAdapter, claudeAdapter, geminiAdapter];

export function getAdapterForHostname(hostname: string): ProviderAdapter | null {
  return ADAPTERS.find((adapter) => adapter.hostnames.includes(hostname)) ?? null;
}
