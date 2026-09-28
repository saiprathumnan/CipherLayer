// Background service worker (MV3). Ephemeral by design — Chrome can suspend
// and restart this worker at any time, so nothing here holds state in module
// scope beyond a short in-memory queue. All cross-context state lives in
// chrome.storage.
//
// This is also the ONLY place the vault's encryption/HMAC keys and their
// IndexedDB-backed storage are touched (see vault/keys.ts's header comment
// for why: it's the one context with an origin the visited page can't
// reach). Content scripts reach the vault exclusively through the message
// handlers below — they never get a direct reference to a vault CryptoKey.
//
// Every message is checked twice before it is acted on: who sent it
// (isTrustedSender) and that it is exactly the shape and size expected
// (validateMessage) — see validate.ts.

import { getOrCreateToken, reverseLookup } from "@vault/index";
import { getAdapterForHostname } from "@browser/adapters";
import { addDetections, STATS_KEY } from "./stats";
import { isTrustedSender, validateMessage, type ValidatedMessage } from "./validate";

const STORAGE_DEFAULTS = {
  protectionMode: "balanced" as const
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(Object.keys(STORAGE_DEFAULTS));
  const toSet: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(STORAGE_DEFAULTS)) {
    if (!(key in existing)) toSet[key] = value;
  }
  if (Object.keys(toSet).length > 0) {
    await chrome.storage.local.set(toSet);
  }
});

const isSupportedHost = (hostname: string): boolean => getAdapterForHostname(hostname) !== null;

// Detection counts are read-modify-write on one storage key, so two handled at
// once could overwrite each other. Run them one after another.
let statsQueue: Promise<void> = Promise.resolve();

function recordDetections(counts: Extract<ValidatedMessage, { kind: "detections" }>["counts"]): Promise<void> {
  statsQueue = statsQueue
    .then(async () => {
      const stored = (await chrome.storage.local.get(STATS_KEY))[STATS_KEY];
      await chrome.storage.local.set({ [STATS_KEY]: addDetections(stored, counts, new Date()) });
    })
    .catch(() => {
      // A stats write must never break the queue for the next one.
    });
  return statsQueue;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!isTrustedSender(sender, chrome.runtime.id, isSupportedHost)) return false;

  const valid = validateMessage(message);
  if (!valid) return false;

  if (valid.kind === "detections") {
    void recordDetections(valid.counts);
    sendResponse({ ok: true });
    return true;
  }

  if (valid.kind === "token") {
    getOrCreateToken(valid.dataType, valid.normalizedValue, valid.originalValue)
      .then((suffix) => sendResponse({ suffix }))
      .catch((err: unknown) => sendResponse({ error: err instanceof Error ? err.message.slice(0, 160) : "vault error" }));
    return true; // response is sent asynchronously
  }

  reverseLookup(valid.dataType, valid.suffix)
    .then((value) => sendResponse({ value }))
    .catch((err: unknown) => sendResponse({ error: err instanceof Error ? err.message.slice(0, 160) : "vault error" }));
  return true;
});
