// Persists the vault's two non-extractable CryptoKeys (AES-256-GCM for
// encrypting stored values, HMAC-SHA256 for deriving deterministic tokens)
// via IndexedDB. This module must only ever run in the background service
// worker — NOT the content script. A content script's Web Storage APIs
// (IndexedDB included) are scoped to the PAGE's origin (chatgpt.com), not
// the extension's; only chrome-extension://<id> contexts (background,
// popup) get a storage partition the visited page can't reach. See
// main-world.ts's header comment for the same boundary from the other side.
//
// Non-extractable means only this: no script can EXPORT the raw key bytes
// through the WebCrypto API (exportKey fails). It does NOT make the key secret
// from someone who can read this browser profile's files — the key object is
// persisted in the profile's IndexedDB — and it does not stop code running in
// the extension's own service worker from USING the key to encrypt, decrypt
// or sign. Do not rely on it as protection against local disk access or a
// compromised extension context. What actually limits the damage is that the
// vault stores nothing at all unless reverse mapping is enabled
// (see vault/index.ts). Losing the IndexedDB record means losing the ability
// to decrypt anything the vault already stored.

const DB_NAME = "cipherlayer-vault-keys";
const DB_VERSION = 1;
const STORE_NAME = "keys";

const AES_KEY_ID = "aes-gcm-vault-key";
const HMAC_KEY_ID = "hmac-token-key";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function getStoredKey(id: string): Promise<CryptoKey | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB get failed"));
    });
  } finally {
    db.close();
  }
}

async function putStoredKey(id: string, key: CryptoKey): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(key, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB put failed"));
    });
  } finally {
    db.close();
  }
}

/**
 * In-memory promise cache, one entry per key id. Without this, two
 * detections handled concurrently (Promise.all over several parts of one
 * message — see chatgpt.ts) before any key exists yet could each see "no
 * key found" and generate two DIFFERENT keys, with the second IndexedDB
 * write silently winning — meaning tokens computed against the first,
 * now-orphaned key would never match anything computed afterwards. Every
 * caller within one service-worker lifetime awaits the SAME in-flight
 * promise instead of racing.
 */
const inFlight = new Map<string, Promise<CryptoKey>>();

async function getOrCreateKey(id: string, generate: () => Promise<CryptoKey>): Promise<CryptoKey> {
  const cached = inFlight.get(id);
  if (cached) return cached;

  const promise = (async () => {
    const existing = await getStoredKey(id);
    if (existing) return existing;
    const key = await generate();
    await putStoredKey(id, key);
    return key;
  })();

  inFlight.set(id, promise);
  try {
    return await promise;
  } catch (err) {
    inFlight.delete(id); // don't poison future calls if this attempt failed
    throw err;
  }
}

export function getOrCreateAesKey(): Promise<CryptoKey> {
  return getOrCreateKey(AES_KEY_ID, () => crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]));
}

export function getOrCreateHmacKey(): Promise<CryptoKey> {
  return getOrCreateKey(HMAC_KEY_ID, () => crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]));
}
