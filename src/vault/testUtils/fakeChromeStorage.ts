// Minimal in-memory stand-in for chrome.storage.local, just enough of the
// surface store.ts/settings.ts actually call. Vitest's "node" environment
// has no `chrome` global at all, so vault tests that touch chrome.storage
// install this before importing the module under test.

export function installFakeChromeStorage(): void {
  const data = new Map<string, unknown>();

  const fake = {
    storage: {
      local: {
        // Like the real API, `get(null)` / `get()` returns everything stored.
        get: (keys?: string | string[] | null) => {
          if (keys === null || keys === undefined) return Promise.resolve(Object.fromEntries(data));
          return Promise.resolve(
            (Array.isArray(keys) ? keys : [keys]).reduce<Record<string, unknown>>((acc, key) => {
              if (data.has(key)) acc[key] = data.get(key);
              return acc;
            }, {})
          );
        },
        set: (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) data.set(key, value);
          return Promise.resolve();
        }
      }
    }
  };

  (globalThis as { chrome?: unknown }).chrome = fake;
}
