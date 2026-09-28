import { describe, expect, it } from "vitest";
import { connectFromIsolated, connectFromMain, HANDSHAKE, isChannelDownNotice, NOTICE, type WindowLike } from "./secureChannel";

// A stand-in for `window` shared by both "worlds": postMessage delivers to every
// listener, asynchronously, with `source` set to the window itself — the way a
// real window behaves.
class FakeWindow implements WindowLike {
  location = { origin: "https://chat.example.test" };
  private listeners = new Set<(event: MessageEvent) => void>();
  addEventListener(_type: "message", listener: (event: MessageEvent) => void): void {
    this.listeners.add(listener);
  }
  removeEventListener(_type: "message", listener: (event: MessageEvent) => void): void {
    this.listeners.delete(listener);
  }
  postMessage(message: unknown, _targetOrigin: string, transfer: Transferable[] = []): void {
    queueMicrotask(() => {
      for (const listener of [...this.listeners]) {
        listener({ data: message, source: this, ports: transfer } as unknown as MessageEvent);
      }
    });
  }
  /** A message whose source is some OTHER window (e.g. an iframe or opener). */
  postFromElsewhere(message: unknown, transfer: Transferable[] = []): void {
    queueMicrotask(() => {
      for (const listener of [...this.listeners]) {
        listener({ data: message, source: {}, ports: transfer } as unknown as MessageEvent);
      }
    });
  }
  get listenerCount(): number {
    return this.listeners.size;
  }
}

function roundTrip(mainPort: MessagePort, isolatedPort: MessagePort): Promise<unknown> {
  return new Promise((resolve) => {
    isolatedPort.addEventListener("message", (e) => resolve((e as MessageEvent).data));
    isolatedPort.start();
    mainPort.postMessage("hello from main");
  });
}

describe("connectFromMain / connectFromIsolated — the handshake", () => {
  it("connects when MAIN loads first", async () => {
    const win = new FakeWindow();
    const main = connectFromMain(win);
    await new Promise((r) => setTimeout(r, 5)); // MAIN announced with nobody listening
    const isolated = connectFromIsolated(win);
    const [mainPort, isolatedPort] = await Promise.all([main, isolated]);
    expect(await roundTrip(mainPort, isolatedPort)).toBe("hello from main");
    mainPort.close();
    isolatedPort.close();
  });

  it("connects when ISOLATED loads first", async () => {
    const win = new FakeWindow();
    const isolated = connectFromIsolated(win);
    await new Promise((r) => setTimeout(r, 5));
    const main = connectFromMain(win);
    const [mainPort, isolatedPort] = await Promise.all([main, isolated]);
    expect(await roundTrip(mainPort, isolatedPort)).toBe("hello from main");
    mainPort.close();
    isolatedPort.close();
  });

  it("removes both window listeners once connected, so later window traffic is ignored", async () => {
    const win = new FakeWindow();
    const [mainPort, isolatedPort] = await Promise.all([connectFromMain(win), connectFromIsolated(win)]);
    await new Promise((r) => setTimeout(r, 5));
    expect(win.listenerCount).toBe(0);
    mainPort.close();
    isolatedPort.close();
  });

  it("MAIN keeps its port when a page script later posts a forged handshake with its own port", async () => {
    const win = new FakeWindow();
    const [mainPort, isolatedPort] = await Promise.all([connectFromMain(win), connectFromIsolated(win)]);

    // A script in the page now tries to hand MAIN a port of its own.
    const attacker = new MessageChannel();
    win.postMessage({ channel: HANDSHAKE, kind: "port" }, win.location.origin, [attacker.port2]);
    await new Promise((r) => setTimeout(r, 5));

    // The real channel is unaffected, and nothing sent on it reaches the attacker's port.
    const seenByAttacker: unknown[] = [];
    attacker.port1.addEventListener("message", (e) => seenByAttacker.push((e as MessageEvent).data));
    attacker.port1.start();
    expect(await roundTrip(mainPort, isolatedPort)).toBe("hello from main");
    expect(seenByAttacker).toEqual([]);

    for (const port of [mainPort, isolatedPort, attacker.port1, attacker.port2]) port.close();
  });

  it("ignores handshake messages that did not come from this window", async () => {
    const win = new FakeWindow();
    const main = connectFromMain(win);
    const stray = new MessageChannel();
    win.postFromElsewhere({ channel: HANDSHAKE, kind: "port" }, [stray.port2]);
    await new Promise((r) => setTimeout(r, 5));
    expect(win.listenerCount).toBe(1); // still waiting: the foreign "port" was not accepted

    const isolated = connectFromIsolated(win);
    const [mainPort, isolatedPort] = await Promise.all([main, isolated]);
    expect(await roundTrip(mainPort, isolatedPort)).toBe("hello from main");
    for (const port of [mainPort, isolatedPort, stray.port1, stray.port2]) port.close();
  });

  it("ignores a 'port' message that carries no port, and unrelated window messages", async () => {
    const win = new FakeWindow();
    const main = connectFromMain(win);
    win.postMessage({ channel: HANDSHAKE, kind: "port" }, win.location.origin); // no transfer
    win.postMessage({ channel: "something-else", kind: "port" }, win.location.origin);
    win.postMessage("just a string", win.location.origin);
    await new Promise((r) => setTimeout(r, 5));
    expect(win.listenerCount).toBe(1);

    const [mainPort, isolatedPort] = await Promise.all([main, connectFromIsolated(win)]);
    mainPort.close();
    isolatedPort.close();
  });

  it("ISOLATED answers only the first 'main-ready' and creates one channel", async () => {
    const win = new FakeWindow();
    const isolated = connectFromIsolated(win);
    win.postMessage({ channel: HANDSHAKE, kind: "main-ready" }, win.location.origin);
    win.postMessage({ channel: HANDSHAKE, kind: "main-ready" }, win.location.origin);
    const port = await isolated;
    await new Promise((r) => setTimeout(r, 5));
    expect(win.listenerCount).toBe(0);
    port.close();
  });
});

describe("channel-down notice", () => {
  it("recognizes only the exact notice", () => {
    expect(isChannelDownNotice({ channel: NOTICE, kind: "channel-down" })).toBe(true);
    expect(isChannelDownNotice({ channel: NOTICE, kind: "other" })).toBe(false);
    expect(isChannelDownNotice({ channel: HANDSHAKE, kind: "channel-down" })).toBe(false);
    expect(isChannelDownNotice(null)).toBe(false);
    expect(isChannelDownNotice("channel-down")).toBe(false);
  });
});
