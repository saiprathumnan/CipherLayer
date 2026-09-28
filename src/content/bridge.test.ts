import { describe, expect, it, vi } from "vitest";
import { createMainBridge } from "./mainBridge";
import { serveIsolated, type IsolatedHandlers, type SanitizeOutcome } from "./isolatedServer";
import { SanitizeFailure } from "./protectBody";
import { LIMITS } from "./shared/protocol";

// Round trips between the two ends of the private channel over real Node
// MessagePorts: the same code paths the extension runs, minus Chrome.

function connect(handlers: Partial<IsolatedHandlers<SanitizeOutcome>> = {}, options = { timeoutMs: 60 }) {
  const { port1, port2 } = new MessageChannel();
  const sanitize = vi.fn(async (texts: string[]): Promise<SanitizeOutcome> => ({
    sanitizedTexts: texts.map((t) => t.toUpperCase()),
    protectedCount: texts.length
  }));
  const showBlocked = vi.fn();
  const afterProtected = vi.fn();
  serveIsolated(port1, { sanitize, showBlocked, afterProtected, ...handlers });

  const onChannelDown = vi.fn();
  const bridge = createMainBridge(Promise.resolve(port2), { ...options, onChannelDown });
  const close = () => {
    port1.close();
    port2.close();
  };
  return { bridge, sanitize, showBlocked, afterProtected, onChannelDown, close, port2 };
}

describe("requestSanitize", () => {
  it("round-trips texts through the isolated side and runs afterProtected once answered", async () => {
    const { bridge, sanitize, afterProtected, close } = connect();
    expect(await bridge.requestSanitize(["abc", "def"])).toEqual(["ABC", "DEF"]);
    expect(sanitize).toHaveBeenCalledWith(["abc", "def"]);
    await new Promise((r) => setTimeout(r, 5));
    expect(afterProtected).toHaveBeenCalledTimes(1);
    close();
  });

  it("does not run afterProtected when nothing was protected", async () => {
    const { bridge, afterProtected, close } = connect({ sanitize: async (texts) => ({ sanitizedTexts: texts, protectedCount: 0 }) });
    await bridge.requestSanitize(["nothing sensitive"]);
    await new Promise((r) => setTimeout(r, 5));
    expect(afterProtected).not.toHaveBeenCalled();
    close();
  });

  it("fails closed immediately, with the right reason, when the isolated side throws", async () => {
    const { bridge, close } = connect({
      sanitize: async () => {
        throw new Error("vault exploded");
      }
    });
    const err = await bridge.requestSanitize(["x"]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SanitizeFailure);
    expect((err as SanitizeFailure).reason).toBe("sanitize-failed");
    close();
  });

  it("fails closed with a timeout when the isolated side never answers", async () => {
    const { bridge, close } = connect({ sanitize: () => new Promise<SanitizeOutcome>(() => {}) });
    const err = await bridge.requestSanitize(["x"]).catch((e: unknown) => e);
    expect((err as SanitizeFailure).reason).toBe("sanitize-timeout");
    close();
  });

  it("never reaches the sanitizer with an oversized request (validated first), and so times out", async () => {
    const { bridge, sanitize, close } = connect();
    const err = await bridge.requestSanitize(["x".repeat(LIMITS.MAX_TOTAL_CHARS + 1)]).catch((e: unknown) => e);
    expect((err as SanitizeFailure).reason).toBe("sanitize-timeout");
    expect(sanitize).not.toHaveBeenCalled();
    close();
  });

  it("caps requests in flight: the 17th is refused instead of queued", async () => {
    const { bridge, close } = connect({ sanitize: () => new Promise<SanitizeOutcome>(() => {}) }, { timeoutMs: 200 });
    const results = await Promise.all(Array.from({ length: 17 }, () => bridge.requestSanitize(["x"]).catch((e: SanitizeFailure) => e.reason)));
    // The refusal is an immediate sanitize-error; the sixteen accepted ones simply time out.
    expect(results.filter((r) => r === "sanitize-failed")).toHaveLength(1);
    expect(results.filter((r) => r === "sanitize-timeout")).toHaveLength(16);
    close();
  });
});

describe("blockedUntilOverride", () => {
  it("shows the banner with the reason and stays blocked until the user overrides", async () => {
    const { bridge, showBlocked, close } = connect();

    let released = false;
    const blocked = bridge.blockedUntilOverride("unreadable-body").then(() => {
      released = true;
    });

    await new Promise((r) => setTimeout(r, 15));
    expect(showBlocked).toHaveBeenCalledTimes(1);
    expect(showBlocked.mock.calls[0]![0]).toMatchObject({ kind: "blocked", reason: "unreadable-body" });
    expect(released).toBe(false); // no timeout of its own: only the user releases it

    showBlocked.mock.calls[0]![1](); // the user clicks "Send unprotected"
    await blocked;
    expect(released).toBe(true);
    close();
  });

  it("ignores an override for an id that is not waiting", async () => {
    const { bridge, showBlocked, port2, close } = connect();
    let released = false;
    void bridge.blockedUntilOverride("schema-mismatch").then(() => {
      released = true;
    });
    await new Promise((r) => setTimeout(r, 15));
    expect(showBlocked).toHaveBeenCalledTimes(1);

    // Something puts an override with a made-up id on the wire: the real waiter must not be released.
    const { port1: peer, port2: unrelated } = new MessageChannel();
    peer.postMessage({ kind: "user-override", id: "not-a-real-id" });
    await new Promise((r) => setTimeout(r, 15));
    expect(released).toBe(false);
    peer.close();
    unrelated.close();
    void port2;
    close();
  });
});

describe("when the channel never comes up", () => {
  it("requestSanitize fails closed and reports the channel down", async () => {
    const onChannelDown = vi.fn();
    const bridge = createMainBridge(new Promise<MessagePort>(() => {}), { timeoutMs: 30, onChannelDown });
    const err = await bridge.requestSanitize(["x"]).catch((e: unknown) => e);
    expect((err as SanitizeFailure).reason).toBe("sanitize-timeout");
    expect(onChannelDown).toHaveBeenCalled();
  });

  it("blockedUntilOverride reports the channel down and never resolves (the send stays blocked)", async () => {
    const onChannelDown = vi.fn();
    const bridge = createMainBridge(new Promise<MessagePort>(() => {}), { timeoutMs: 30, onChannelDown });
    let resolved = false;
    void bridge.blockedUntilOverride("sanitize-timeout").then(() => {
      resolved = true;
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(onChannelDown).toHaveBeenCalled();
    expect(resolved).toBe(false);
  });
});

describe("serveIsolated drops what it does not understand", () => {
  it("ignores malformed messages without calling any handler or replying", async () => {
    const { port1, port2 } = new MessageChannel();
    const sanitize = vi.fn();
    const showBlocked = vi.fn();
    serveIsolated(port1, { sanitize, showBlocked });

    const replies: unknown[] = [];
    port2.addEventListener("message", (e) => replies.push((e as MessageEvent).data));
    port2.start();

    port2.postMessage("a string");
    port2.postMessage({ kind: "sanitize-request", id: "bad id", texts: ["x"] });
    port2.postMessage({ kind: "sanitize-request", id: "ok", texts: [1] });
    port2.postMessage({ kind: "blocked", id: "ok", reason: "not-a-reason" });
    port2.postMessage({ kind: "user-override", id: "ok" });
    await new Promise((r) => setTimeout(r, 20));

    expect(sanitize).not.toHaveBeenCalled();
    expect(showBlocked).not.toHaveBeenCalled();
    expect(replies).toEqual([]);
    port1.close();
    port2.close();
  });
});
