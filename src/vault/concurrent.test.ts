import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeChromeStorage } from "./testUtils/fakeChromeStorage";
import { STORY, STORY_SECRETS } from "../core/sanitizer/story.fixture";

const DB_NAME = "cipherlayer-vault-keys"; // must match keys.ts's internal constant

function deleteDb(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  vi.resetModules();
  await deleteDb();
  installFakeChromeStorage();
});

// Claude's web client sends /title and /completion at the same moment, both
// carrying the user's first message — so the real vault sees the SAME values
// minted twice concurrently, on a brand-new profile (keys don't exist yet).
describe("vault under Claude's concurrent /title + /completion pattern", () => {
  it("two simultaneous sanitize() calls on a fresh vault agree and both succeed", async () => {
    const { detect } = await import("../core/detector");
    const { sanitize } = await import("../core/sanitizer");
    const { getOrCreateToken } = await import("./index");

    const run = () => sanitize(STORY, detect(STORY), (type, normalized, original) => getOrCreateToken(type, normalized, original));
    const [completion, title] = await Promise.all([run(), run()]);

    expect(completion.sanitizedText).toBe(title.sanitizedText);
    expect(completion.replacements).toHaveLength(STORY_SECRETS.length);
    for (const { value } of STORY_SECRETS) {
      expect(completion.sanitizedText).not.toContain(value);
    }
  });

  it("by default stores nothing at all — no secret, no ciphertext, no record in chrome.storage", async () => {
    const { detect } = await import("../core/detector");
    const { sanitize } = await import("../core/sanitizer");
    const { getOrCreateToken } = await import("./index");

    await sanitize(STORY, detect(STORY), (type, normalized, original) => getOrCreateToken(type, normalized, original));

    const stored = await chrome.storage.local.get(null);
    expect(Object.keys(stored).filter((k) => k.startsWith("vault:"))).toEqual([]);
  });

  it("with reverse mapping on, stores every value encrypted — no plaintext of any secret in chrome.storage", async () => {
    const { detect } = await import("../core/detector");
    const { sanitize } = await import("../core/sanitizer");
    const { getOrCreateToken } = await import("./index");
    const { updateSettings } = await import("./settings");
    await updateSettings({ reverseMappingEnabled: true });

    await sanitize(STORY, detect(STORY), (type, normalized, original) => getOrCreateToken(type, normalized, original));

    const stored = JSON.stringify(await chrome.storage.local.get(null));
    expect(stored).toContain("vault:BANK_ACCOUNT_"); // the new type really persisted
    expect(stored).toContain("vault:AADHAAR_");
    for (const { value } of STORY_SECRETS) {
      expect(stored, `"${value}" found in plaintext at rest`).not.toContain(value);
    }
    for (const compact of ["123456789012", "50100123456789", "30123456789", "ABCDE1234F"]) {
      expect(stored).not.toContain(compact);
    }
  });

  it("the whole story round-trips through the vault in well under the 3s sanitize timeout", async () => {
    const { detect } = await import("../core/detector");
    const { sanitize } = await import("../core/sanitizer");
    const { getOrCreateToken } = await import("./index");

    const started = performance.now();
    await Promise.all(
      [0, 1].map(() => sanitize(STORY, detect(STORY), (type, normalized, original) => getOrCreateToken(type, normalized, original)))
    );
    const elapsed = performance.now() - started;

    // Node + fake IndexedDB is far faster than a real browser, so this is a
    // sanity ceiling (catches accidental serialization/quadratic behavior),
    // not a promise about real-world latency.
    expect(elapsed).toBeLessThan(1500);
  });
});
