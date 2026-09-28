import { afterEach, describe, expect, it, vi } from "vitest";
import { installXhrInterceptor, type XhrInterceptHooks, type XhrPrototype } from "./xhrIntercept";

const BASE = "https://gemini.google.com/app";
const PROMPT_PATH = "/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate";

/** A stand-in for XMLHttpRequest that records what the "native" methods received. */
class FakeXhr {
  static sent: { xhr: FakeXhr; body: unknown }[] = [];
  static opened: unknown[][] = [];
  static aborted = 0;
  open(...args: unknown[]): void {
    FakeXhr.opened.push(args);
  }
  send(body?: unknown): void {
    FakeXhr.sent.push({ xhr: this, body });
  }
  abort(): void {
    FakeXhr.aborted += 1;
  }
}

function install(hooks: Partial<XhrInterceptHooks> = {}): {
  protect: ReturnType<typeof vi.fn>;
  matches: ReturnType<typeof vi.fn>;
} {
  const matches = vi.fn((path: string, method: string) => method === "POST" && path === PROMPT_PATH);
  const protect = vi.fn(async (_path: string, _method: string, body: unknown) => `PROTECTED(${String(body)})`);
  installXhrInterceptor(FakeXhr.prototype as unknown as XhrPrototype, { matches, protect, ...hooks }, BASE);
  return { protect, matches };
}

function req(method: string, url: string, isAsync = true): FakeXhr {
  const xhr = new FakeXhr();
  xhr.open(method, url, isAsync);
  return xhr;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// Each test reinstalls onto a fresh prototype so patches don't stack.
const pristine = { open: FakeXhr.prototype.open, send: FakeXhr.prototype.send, abort: FakeXhr.prototype.abort };
afterEach(() => {
  FakeXhr.prototype.open = pristine.open;
  FakeXhr.prototype.send = pristine.send;
  FakeXhr.prototype.abort = pristine.abort;
  FakeXhr.sent = [];
  FakeXhr.opened = [];
  FakeXhr.aborted = 0;
});

describe("installXhrInterceptor — requests it must not touch", () => {
  it("forwards a non-matching request synchronously, body untouched", () => {
    const { protect } = install();
    const xhr = req("POST", "/_/BardChatUi/data/batchexecute?rpcids=x");
    xhr.send("f.req=abc");
    expect(FakeXhr.sent).toEqual([{ xhr, body: "f.req=abc" }]);
    expect(protect).not.toHaveBeenCalled();
  });

  it("forwards a matching path with a non-matching method (GET) synchronously", () => {
    const { protect } = install();
    const xhr = req("GET", PROMPT_PATH);
    xhr.send("x");
    expect(FakeXhr.sent).toHaveLength(1);
    expect(protect).not.toHaveBeenCalled();
  });

  it("forwards a body-less send synchronously", () => {
    const { protect } = install();
    const xhr = req("POST", PROMPT_PATH);
    xhr.send();
    expect(FakeXhr.sent).toEqual([{ xhr, body: undefined }]);
    expect(protect).not.toHaveBeenCalled();
  });

  it("forwards open() arguments exactly as given", () => {
    install();
    const xhr = new FakeXhr();
    xhr.open("POST", "/x", true, "user", "pw");
    expect(FakeXhr.opened).toEqual([["POST", "/x", true, "user", "pw"]]);
  });

  it("never intercepts a request whose URL can't be parsed", () => {
    const { protect } = install();
    const xhr = new FakeXhr();
    xhr.open("POST", "http://[bad url", true);
    xhr.send("body");
    expect(FakeXhr.sent).toHaveLength(1);
    expect(protect).not.toHaveBeenCalled();
  });
});

describe("installXhrInterceptor — a protected request", () => {
  it("defers the native send until protect() resolves, then sends the replacement body", async () => {
    let resolveProtect!: (body: string | null) => void;
    const { protect } = install({ protect: () => new Promise((resolve) => (resolveProtect = resolve)) });

    const xhr = req("POST", `${PROMPT_PATH}?bl=x&_reqid=1`);
    xhr.send("ORIGINAL");

    await flush();
    expect(FakeXhr.sent).toHaveLength(0); // still waiting on sanitization
    expect(protect).not.toHaveBeenCalled(); // (the default hook was replaced by the deferred one)

    resolveProtect("SANITIZED");
    await flush();
    expect(FakeXhr.sent).toEqual([{ xhr, body: "SANITIZED" }]);
  });

  it("passes the URL's pathname (no query string) and the original body to protect()", async () => {
    const { protect } = install();
    req("POST", `${PROMPT_PATH}?bl=x&_reqid=1`).send("ORIGINAL");
    await flush();
    expect(protect).toHaveBeenCalledWith(PROMPT_PATH, "POST", "ORIGINAL");
  });

  it("resolves a relative URL against the page URL", async () => {
    const { matches } = install();
    req("POST", `/u/1${PROMPT_PATH}`).send("x");
    expect(matches).toHaveBeenCalledWith(`/u/1${PROMPT_PATH}`, "POST");
  });

  it("sends the ORIGINAL body when protect() says null (not a prompt / user overrode a block)", async () => {
    install({ protect: async () => null });
    const xhr = req("POST", PROMPT_PATH);
    xhr.send("ORIGINAL");
    await flush();
    expect(FakeXhr.sent).toEqual([{ xhr, body: "ORIGINAL" }]);
  });

  it("does not send if the page abort()s while sanitization is pending", async () => {
    let resolveProtect!: (body: string | null) => void;
    install({ protect: () => new Promise((resolve) => (resolveProtect = resolve)) });

    const xhr = req("POST", PROMPT_PATH);
    xhr.send("ORIGINAL");
    xhr.abort();
    resolveProtect("SANITIZED");
    await flush();

    expect(FakeXhr.sent).toHaveLength(0);
    expect(FakeXhr.aborted).toBe(1); // native abort still ran
  });

  it("does not send a stale body if the object was re-open()ed during sanitization", async () => {
    let resolveProtect!: (body: string | null) => void;
    install({ protect: () => new Promise((resolve) => (resolveProtect = resolve)) });

    const xhr = req("POST", PROMPT_PATH);
    xhr.send("OLD");
    xhr.open("GET", "/somewhere-else", true);
    resolveProtect("SANITIZED");
    await flush();

    expect(FakeXhr.sent).toHaveLength(0);
  });

  it("does NOT send anything if protect() rejects (never falls back to raw)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    install({ protect: () => Promise.reject(new Error("boom")) });
    req("POST", PROMPT_PATH).send("ORIGINAL");
    await flush();
    expect(FakeXhr.sent).toHaveLength(0);
    spy.mockRestore();
  });

  it("does not let a throw from the native send escape as an unhandled rejection", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    FakeXhr.prototype.send = () => {
      throw new Error("InvalidStateError");
    };
    install();
    req("POST", PROMPT_PATH).send("ORIGINAL");
    await expect(flush()).resolves.toBeUndefined();
    spy.mockRestore();
  });

  it("refuses a synchronous XHR to a protected endpoint rather than sending it raw", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { protect } = install();
    const xhr = req("POST", PROMPT_PATH, false);
    expect(() => xhr.send("ORIGINAL")).toThrow(/synchronous/i);
    expect(FakeXhr.sent).toHaveLength(0);
    expect(protect).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
