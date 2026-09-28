// Runs in the MAIN world (the page's real JS context — see manifest.config.ts)
// so it can see and override the actual `window.fetch` / XMLHttpRequest the
// provider's app calls, not an isolated-world copy of them. This is the
// network-level interception point chosen over rewriting the visible
// composer DOM: React/Angular own that DOM node, so editing it directly
// doesn't reliably survive their next render, but the request body is the
// ground truth of what's about to be sent regardless of what the UI shows.
//
// Provider-specific request shapes live in @browser/adapters, not here —
// this file just picks the adapter for the current site and defers to it.
// Requests are intercepted at both transports providers actually use:
// window.fetch (ChatGPT, Claude) and XMLHttpRequest (Gemini) — see
// protectBody.ts for the shared sanitize flow and xhrIntercept.ts for the
// XHR-specific deferral.
//
// Everything below the page-visible surface talks to the ISOLATED world over a
// private MessageChannel (shared/secureChannel.ts), never over window
// messages the page could read or forge.
//
// Deliberately kept minimal otherwise: this script must NOT import
// chrome.storage, chrome.runtime, or anything vault-related. MAIN-world
// scripts run inside the actual visited page and share ITS storage
// partition (IndexedDB, localStorage) — only the isolated-world content
// script and the background service worker get a storage partition the
// page itself cannot read (chrome.storage). Keeping key/vault access out of
// this file is a security boundary, not a style choice.

import { getAdapterForHostname, isPromptRequest } from "@browser/adapters";
// Pure pattern/context/entropy detection under the hood — no chrome.*
// dependency, so this is safe to bundle here (see the security-boundary
// comment above: this is NOT vault/key access, just text analysis).
import { finalScanFindsResidualSecret } from "./finalScan";
import { createMainBridge } from "./mainBridge";
import { encodeBody, protectBody, readBody, type ProtectDeps } from "./protectBody";
import { currentHostname } from "./shared/hostname";
import { connectFromMain, NOTICE } from "./shared/secureChannel";
import { installXhrInterceptor, type XhrPrototype } from "./xhrIntercept";

const adapter = getAdapterForHostname(currentHostname(window));

const originalFetch = window.fetch.bind(window);

// No adapter means nothing is intercepted, so there is nothing to connect.
const bridge = createMainBridge(adapter ? connectFromMain(window) : new Promise<MessagePort>(() => {}), {
  onChannelDown: () => window.postMessage({ channel: NOTICE, kind: "channel-down" }, window.location.origin)
});

// Everything transport-independent (decode, extract, sanitize, final scan,
// fail closed) lives in protectBody.ts; fetch and XHR below only differ in
// how they read the body in and hand the result back out.
const protectDeps: ProtectDeps = {
  requestSanitize: bridge.requestSanitize,
  blockedUntilOverride: bridge.blockedUntilOverride,
  finalScan: finalScanFindsResidualSecret
};

/** Relative URLs resolve against the frame's own base, which is also right inside about:blank frames. */
function resolvePath(url: string): string | null {
  try {
    return new URL(url, document.baseURI).pathname;
  } catch {
    return null;
  }
}

async function interceptedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" || input instanceof URL ? input.toString() : input.url;
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();

  const path = resolvePath(url);
  if (path === null || !adapter || !adapter.matchesRequest(path, method)) {
    return originalFetch(input, init);
  }

  // A Request object carries its body inside the Request rather than in `init`.
  const raw = init?.body ?? (input instanceof Request ? await input.clone().arrayBuffer() : undefined);
  const read = await readBody(raw);

  if (read.status === "absent") return originalFetch(input, init);

  if (read.status === "unreadable") {
    // A body we cannot read. On the prompt endpoint that is exactly how a request-format change
    // would silently switch protection off, so it is blocked until the user decides.
    if (isPromptRequest(adapter, path, method)) await bridge.blockedUntilOverride("unreadable-body");
    return originalFetch(input, init);
  }

  const protectedBody = await protectBody(adapter, path, read.body, protectDeps);
  if (protectedBody === null) {
    return originalFetch(input, init); // not a prompt request, or blocked and the user overrode — send the original
  }

  const newBody = (await encodeBody(read.body, protectedBody.text)) as BodyInit;

  if (input instanceof Request) {
    const reconstructed = new Request(input, { body: newBody });
    return originalFetch(reconstructed);
  }
  return originalFetch(input, { ...init, body: newBody });
}

if (adapter) {
  window.fetch = interceptedFetch as typeof window.fetch;

  // Gemini sends prompts over XMLHttpRequest, not fetch (see
  // @browser/adapters/gemini.ts), so patching fetch alone would leave it
  // unprotected. Non-matching XHRs are forwarded synchronously and untouched.
  installXhrInterceptor(
    XMLHttpRequest.prototype as unknown as XhrPrototype,
    {
      matches: (path, method) => adapter.matchesRequest(path, method),
      protect: async (path, method, raw) => {
        const read = await readBody(raw);
        if (read.status === "absent") return null;
        if (read.status === "unreadable") {
          if (isPromptRequest(adapter, path, method)) await bridge.blockedUntilOverride("unreadable-body");
          return null; // blocked and overridden (or not a prompt request): send the original
        }
        const protectedBody = await protectBody(adapter, path, read.body, protectDeps);
        if (protectedBody === null) return null;
        return encodeBody(read.body, protectedBody.text);
      }
    },
    document.baseURI
  );

  console.info(
    `[CipherLayer] fetch + XHR interception installed (MAIN world) — provider: ${adapter.id} (build ${__CL_BUILD__})`
  );
} else {
  // Shouldn't happen: manifest.config.ts's content_script `matches` should
  // only ever inject this script on a site the adapter registry also
  // knows about. If it does happen, fail closed by doing nothing rather
  // than guessing — an uninstalled interceptor means nothing here touches
  // outgoing requests at all, which is safer than a half-configured one.
  console.warn("[CipherLayer] no adapter for hostname", currentHostname(window), "— interception NOT installed");
}
