// MAIN-world end of the private channel (see shared/secureChannel.ts and
// shared/protocol.ts). Turns "sanitize this" and "ask the user" into promises,
// so protectBody's fail-closed flow doesn't need to know a MessagePort exists.
//
// Kept free of `window` (it gets the port as a promise) so it can be tested
// with a Node MessageChannel.

import { parseIsolatedToMain, SANITIZE_TIMEOUT_MS, type BlockedReason } from "./shared/protocol";
import { SanitizeFailure } from "./protectBody";

// Page scripts run in this same JavaScript world and can replace built-in
// prototypes AFTER this script has loaded. Take the two we depend on now, so a
// later patch of MessageEvent.data or MessagePort.postMessage cannot spy on, or
// rewrite, traffic through the port. (Anything that already ran before this
// script is out of reach of this defence — see docs/security/security-limitations.md.)
const pristineData: ((this: MessageEvent) => unknown) | undefined =
  typeof MessageEvent !== "undefined" ? Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data")?.get : undefined;
const pristinePostMessage: ((this: MessagePort, message: unknown) => void) | undefined =
  typeof MessagePort !== "undefined" ? (MessagePort.prototype.postMessage as (this: MessagePort, message: unknown) => void) : undefined;

function readData(event: MessageEvent): unknown {
  return pristineData ? pristineData.call(event) : event.data;
}

export interface MainBridge {
  /** Rejects with SanitizeFailure on error or timeout. */
  requestSanitize: (texts: string[]) => Promise<string[]>;
  /** Shows the blocked banner; resolves only when the user clicks "Send unprotected". Never resolves if there is no channel. */
  blockedUntilOverride: (reason: BlockedReason) => Promise<void>;
}

export interface BridgeOptions {
  timeoutMs?: number;
  /** Called when a request needed the channel and it never came up. */
  onChannelDown?: () => void;
}

export function createMainBridge(portPromise: Promise<MessagePort>, options: BridgeOptions = {}): MainBridge {
  const timeoutMs = options.timeoutMs ?? SANITIZE_TIMEOUT_MS;

  let port: MessagePort | null = null;
  let counter = 0;
  const pending = new Map<string, { resolve: (texts: string[]) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  const overrideWaiters = new Map<string, () => void>();

  const nextId = (): string => `${Date.now().toString(36)}-${(++counter).toString(36)}`;

  const send = (message: unknown): void => {
    if (!port) return;
    if (pristinePostMessage) pristinePostMessage.call(port, message);
    else port.postMessage(message);
  };

  const onMessage = (event: MessageEvent): void => {
    const msg = parseIsolatedToMain(readData(event));
    if (!msg) return;

    if (msg.kind === "sanitize-response") {
      const waiter = pending.get(msg.id);
      if (!waiter) return;
      clearTimeout(waiter.timer);
      pending.delete(msg.id);
      waiter.resolve(msg.sanitizedTexts);
    } else if (msg.kind === "sanitize-error") {
      // The isolated world tried and threw — fail closed now instead of sitting out the whole timeout.
      const waiter = pending.get(msg.id);
      if (!waiter) return;
      clearTimeout(waiter.timer);
      pending.delete(msg.id);
      waiter.reject(new SanitizeFailure("sanitize-failed"));
    } else {
      const release = overrideWaiters.get(msg.id);
      if (!release) return; // an override for something that isn't waiting: ignore
      overrideWaiters.delete(msg.id);
      release();
    }
  };

  void portPromise.then((p) => {
    port = p;
    p.addEventListener("message", onMessage);
    p.start();
  });

  /** The port, or null if it doesn't come up within the timeout. */
  async function getPort(): Promise<MessagePort | null> {
    if (port) return port;
    return Promise.race([
      portPromise.then(() => port),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))
    ]);
  }

  return {
    async requestSanitize(texts) {
      if (!(await getPort())) {
        options.onChannelDown?.();
        throw new SanitizeFailure("sanitize-timeout");
      }
      const id = nextId();
      return new Promise<string[]>((resolve, reject) => {
        const timer = setTimeout(() => {
          if (pending.delete(id)) reject(new SanitizeFailure("sanitize-timeout"));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        send({ kind: "sanitize-request", id, texts });
      });
    },

    async blockedUntilOverride(reason) {
      if (!(await getPort())) {
        // No way to ask the user, so the send simply stays blocked (fail closed).
        options.onChannelDown?.();
        return new Promise<void>(() => {});
      }
      const id = nextId();
      return new Promise<void>((resolve) => {
        overrideWaiters.set(id, resolve);
        send({ kind: "blocked", id, reason });
      });
    }
  };
}
