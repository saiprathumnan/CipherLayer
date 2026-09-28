// Sets up the private channel between the MAIN-world and ISOLATED-world content
// scripts (see protocol.ts for why it must be private).
//
// The two scripts run at document_start, in an order Chrome does not promise.
// They find each other with a short handshake on `window`, and the ISOLATED
// side then hands the MAIN side one end of a fresh MessageChannel:
//
//   MAIN     posts  "main-ready"      (and again whenever it hears "isolated-ready")
//   ISOLATED posts  "isolated-ready"
//   ISOLATED, on "main-ready": creates a MessageChannel, keeps port1, posts "port"
//             carrying port2 as a TRANSFERRED object
//   MAIN, on "port": takes port2 and stops listening
//
// Whichever script loads first, the second one triggers the exchange. After
// the port is adopted both sides remove their window listeners, so anything a
// page script posts to `window` from then on — including a forged handshake —
// is ignored, and page scripts never get the port, so they cannot send on it or
// read from it.
//
// What this does NOT protect against: a hostile script that runs BEFORE these
// two content scripts and is already listening on `window` when the "port"
// message is posted could take the port. Chrome runs document_start content
// scripts ahead of page scripts, but this extension's loader stubs pull in
// their code with a dynamic import, so that ordering is not absolute. See
// docs/security/security-limitations.md.

export const HANDSHAKE = "cipherlayer/handshake" as const;

/**
 * A one-way, UNAUTHENTICATED hint from the MAIN world to the ISOLATED world:
 * "the private channel never came up, so a send was blocked and I cannot ask
 * the user about it". It carries no authority — the worst a page script can do
 * by forging it is make CipherLayer show an informational (non-overridable)
 * banner, which is why it is allowed to travel over `window`.
 */
export const NOTICE = "cipherlayer/notice" as const;

export function isChannelDownNotice(data: unknown): boolean {
  return typeof data === "object" && data !== null && (data as { channel?: unknown }).channel === NOTICE && (data as { kind?: unknown }).kind === "channel-down";
}

/** The slice of `window` this needs, so it can be tested with a stand-in. */
export interface WindowLike {
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
  location: { origin: string };
}

type HandshakeKind = "main-ready" | "isolated-ready" | "port";

interface HandshakeMsg {
  channel: typeof HANDSHAKE;
  kind: HandshakeKind;
}

function parseHandshake(data: unknown): HandshakeMsg | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as { channel?: unknown; kind?: unknown };
  if (d.channel !== HANDSHAKE) return null;
  if (d.kind !== "main-ready" && d.kind !== "isolated-ready" && d.kind !== "port") return null;
  return { channel: HANDSHAKE, kind: d.kind };
}

function post(win: WindowLike, kind: HandshakeKind, transfer?: Transferable[]): void {
  const message: HandshakeMsg = { channel: HANDSHAKE, kind };
  if (transfer) win.postMessage(message, win.location.origin, transfer);
  else win.postMessage(message, win.location.origin);
}

/** MAIN-world side. Resolves with the port once the ISOLATED world has handed it over. */
export function connectFromMain(win: WindowLike): Promise<MessagePort> {
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent): void => {
      if (event.source !== (win as unknown)) return; // only messages from this very window
      const msg = parseHandshake(event.data);
      if (!msg) return;

      if (msg.kind === "isolated-ready") {
        post(win, "main-ready"); // the other side loaded after we announced — announce again
        return;
      }

      if (msg.kind === "port") {
        const port = event.ports[0];
        if (!port) return;
        win.removeEventListener("message", onMessage); // first port wins; later handshakes are ignored
        resolve(port);
      }
    };

    win.addEventListener("message", onMessage);
    post(win, "main-ready");
  });
}

/** ISOLATED-world side. Resolves with the local end of the channel once MAIN has announced itself. */
export function connectFromIsolated(win: WindowLike): Promise<MessagePort> {
  return new Promise((resolve) => {
    let done = false;

    const onMessage = (event: MessageEvent): void => {
      if (done) return;
      if (event.source !== (win as unknown)) return;
      const msg = parseHandshake(event.data);
      if (!msg || msg.kind !== "main-ready") return;

      done = true;
      win.removeEventListener("message", onMessage);

      const channel = new MessageChannel();
      post(win, "port", [channel.port2]);
      resolve(channel.port1);
    };

    win.addEventListener("message", onMessage);
    post(win, "isolated-ready");
  });
}
