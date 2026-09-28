// ISOLATED-world end of the private channel. Listens on the port for sanitize
// requests and blocked notices from the MAIN world, validates each one, and
// answers. Everything provider- and chrome-specific (detection, the vault, the
// toast, the banner) is injected, so this can be tested with a Node
// MessageChannel.

import { parseMainToIsolated, type BlockedMsg } from "./shared/protocol";

export interface SanitizeOutcome {
  sanitizedTexts: string[];
  protectedCount: number;
}

export interface IsolatedHandlers<T extends SanitizeOutcome> {
  /** Produces the sanitized texts. May throw; the MAIN world then fails closed. */
  sanitize: (texts: string[]) => Promise<T>;
  /** Runs AFTER the answer has been sent, only when something was protected (toast, stats, on-screen mask). */
  afterProtected?: (outcome: T) => void;
  /** Shows a blocked banner; `override` tells the MAIN world the user chose "Send unprotected". */
  showBlocked: (msg: BlockedMsg, override: () => void) => void;
}

/** More than this many unanswered requests at once is not a person typing. */
const MAX_IN_FLIGHT = 16;

export function serveIsolated<T extends SanitizeOutcome>(port: MessagePort, handlers: IsolatedHandlers<T>): void {
  let inFlight = 0;

  port.addEventListener("message", (event: MessageEvent) => {
    const msg = parseMainToIsolated(event.data);
    if (!msg) return; // malformed, oversized, or unknown: dropped

    if (msg.kind === "blocked") {
      handlers.showBlocked(msg, () => port.postMessage({ kind: "user-override", id: msg.id }));
      return;
    }

    if (inFlight >= MAX_IN_FLIGHT) {
      port.postMessage({ kind: "sanitize-error", id: msg.id, message: "too many requests in flight" });
      return;
    }

    inFlight++;
    handlers
      .sanitize(msg.texts)
      .then(
        (outcome) => {
          port.postMessage({
            kind: "sanitize-response",
            id: msg.id,
            sanitizedTexts: outcome.sanitizedTexts,
            protectedCount: outcome.protectedCount
          });
          if (outcome.protectedCount > 0) handlers.afterProtected?.(outcome);
        },
        (err: unknown) => {
          // Diagnostic only: an Error's message, never user text.
          const message = err instanceof Error ? err.message.slice(0, 160) : "unknown error";
          port.postMessage({ kind: "sanitize-error", id: msg.id, message });
        }
      )
      .finally(() => {
        inFlight--;
      });
  });
  port.start();
}
