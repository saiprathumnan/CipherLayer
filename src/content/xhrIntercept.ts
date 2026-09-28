// XMLHttpRequest interception. Gemini sends prompts over XHR, not fetch (see
// @browser/adapters/gemini.ts), so patching window.fetch alone would leave it
// completely unprotected.
//
// The hard part is that XHR.send() is synchronous while sanitizing is not (it
// round-trips through the isolated world and the vault). So for a request the
// adapter claims, send() returns immediately and the REAL send is deferred
// until the async pipeline finishes. Everything else — every non-matching
// request, which is nearly all of a page's XHR traffic — goes straight to the
// native send on the same tick, unchanged.

/**
 * The slice of XMLHttpRequest.prototype this file touches. Declared with
 * method syntax so the real prototype (which has overloads) is assignable.
 */
export interface XhrPrototype {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- must forward whatever arity the page used
  open(...args: any[]): unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  send(...args: any[]): unknown;
  abort(): unknown;
}

export interface XhrInterceptHooks {
  matches: (path: string, method: string) => boolean;
  /**
   * Resolves to the body to actually send, or null for "send the original
   * unchanged". Must never reject (see protectBody) — but if it does, the
   * request is simply not sent rather than sent raw.
   */
  protect: (path: string, method: string, body: unknown) => Promise<XMLHttpRequestBodyInit | null>;
}

interface XhrState {
  method: string;
  path: string | null;
  async: boolean;
  cancelled: boolean;
}

export function installXhrInterceptor(proto: XhrPrototype, hooks: XhrInterceptHooks, baseUrl: string): void {
  const originalOpen = proto.open;
  const originalSend = proto.send;
  const originalAbort = proto.abort;

  // WeakMap rather than expando properties: the page can enumerate/replace
  // properties on its own XHR objects, and we must not leave marks on them.
  const states = new WeakMap<object, XhrState>();

  proto.open = function (this: object, ...args: unknown[]): unknown {
    const [method, url, isAsync] = args;
    let path: string | null = null;
    try {
      path = new URL(String(url), baseUrl).pathname;
    } catch {
      // Unparseable URL — the native open() will surface its own error; never intercepted.
    }
    states.set(this, { method: String(method).toUpperCase(), path, async: isAsync !== false, cancelled: false });
    return originalOpen.apply(this, args);
  };

  proto.send = function (this: object, ...args: unknown[]): unknown {
    const body = args[0];
    const state = states.get(this);
    if (
      !state ||
      state.path === null ||
      body === null ||
      body === undefined ||
      !hooks.matches(state.path, state.method)
    ) {
      return originalSend.apply(this, args);
    }

    if (!state.async) {
      // A synchronous XHR can't wait for the async sanitize pipeline, and
      // sending it as-is would leak. Nothing legitimate does this to a
      // prompt endpoint; refuse it the way a failed sync request fails.
      console.warn("[CipherLayer] blocked a synchronous XHR to a protected endpoint");
      throw new DOMException("CipherLayer cannot protect a synchronous request", "NetworkError");
    }

    const path = state.path;
    state.cancelled = false;

    hooks.protect(path, state.method, body).then(
      (replacement) => {
        // abort() — or a fresh open() reusing the object — while we were
        // still sanitizing means the page no longer wants this send.
        if (state.cancelled || states.get(this) !== state) return;
        try {
          originalSend.call(this, replacement ?? body);
        } catch (err) {
          console.error("[CipherLayer] deferred XHR send failed —", err);
        }
      },
      (err: unknown) => {
        console.error("[CipherLayer] protecting an XHR failed; the request was NOT sent —", err);
      }
    );
    return undefined;
  };

  proto.abort = function (this: object): unknown {
    const state = states.get(this);
    if (state) state.cancelled = true;
    return originalAbort.call(this);
  };
}
