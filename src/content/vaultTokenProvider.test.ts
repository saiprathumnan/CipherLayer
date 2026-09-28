import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SUFFIX_CACHE_TTL_MS, vaultTokenProvider } from "./vaultTokenProvider";

const sendMessage = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  sendMessage.mockReset();
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("vaultTokenProvider", () => {
  it("relays to the background worker and returns its suffix", async () => {
    sendMessage.mockResolvedValue({ suffix: "abc123" });
    const getSuffix = vaultTokenProvider();

    await expect(getSuffix("PAN", "ABCDE1234F", "abcde1234f")).resolves.toBe("abc123");
    expect(sendMessage).toHaveBeenCalledWith({
      type: "cipherlayer/vault-get-or-create-token",
      dataType: "PAN",
      normalizedValue: "ABCDE1234F",
      originalValue: "abcde1234f"
    });
  });

  it("reuses the lookup for the same value — Claude's /title and /completion carry the same text", async () => {
    sendMessage.mockResolvedValue({ suffix: "abc123" });
    const getSuffix = vaultTokenProvider();

    // Both requests ask at the same moment.
    const [a, b] = await Promise.all([getSuffix("AADHAAR", "123456789012", "1234 5678 9012"), getSuffix("AADHAAR", "123456789012", "1234-5678-9012")]);

    expect(a).toBe(b);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("does not conflate different values or different types", async () => {
    sendMessage.mockResolvedValue({ suffix: "s" });
    const getSuffix = vaultTokenProvider();

    await getSuffix("AADHAAR", "123456789012", "x");
    await getSuffix("AADHAAR", "234567890123", "x");
    await getSuffix("BANK_ACCOUNT", "123456789012", "x"); // same digits, different type

    expect(sendMessage).toHaveBeenCalledTimes(3);
  });

  it("never remembers a failure — the next call retries", async () => {
    sendMessage.mockRejectedValueOnce(new Error("worker unreachable")).mockResolvedValueOnce({ suffix: "ok1234" });
    const getSuffix = vaultTokenProvider();

    await expect(getSuffix("PAN", "ABCDE1234F", "x")).rejects.toThrow("worker unreachable");
    await expect(getSuffix("PAN", "ABCDE1234F", "x")).resolves.toBe("ok1234");
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it("treats an { error } reply as a failure and does not cache it", async () => {
    sendMessage.mockResolvedValueOnce({ error: "vault broke" }).mockResolvedValueOnce({ suffix: "ok1234" });
    const getSuffix = vaultTokenProvider();

    await expect(getSuffix("PAN", "ABCDE1234F", "x")).rejects.toThrow("vault broke");
    await expect(getSuffix("PAN", "ABCDE1234F", "x")).resolves.toBe("ok1234");
  });

  it("forgets a value after the TTL so secrets don't sit in memory for the tab's lifetime", async () => {
    sendMessage.mockResolvedValue({ suffix: "abc123" });
    const getSuffix = vaultTokenProvider();

    await getSuffix("PAN", "ABCDE1234F", "x");
    await vi.advanceTimersByTimeAsync(SUFFIX_CACHE_TTL_MS - 1);
    await getSuffix("PAN", "ABCDE1234F", "x");
    expect(sendMessage).toHaveBeenCalledTimes(1); // still cached just inside the window

    await vi.advanceTimersByTimeAsync(2);
    await getSuffix("PAN", "ABCDE1234F", "x");
    expect(sendMessage).toHaveBeenCalledTimes(2); // expired → asked again
  });
});
