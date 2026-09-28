// AES-256-GCM encrypt/decrypt for vault entries (CipherLayer.md §13). GCM is
// an authenticated mode — decryption fails loudly (throws) if the
// ciphertext was tampered with, rather than silently returning garbage.

const IV_BYTES = 12; // 96-bit IV, the standard/recommended size for AES-GCM

function toBase64(bytes: Uint8Array | ArrayBuffer): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const b of arr) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface EncryptedValue {
  ivB64: string;
  ciphertextB64: string;
}

/** A fresh random IV every call — reusing an IV with the same AES-GCM key breaks its security guarantees, so this is never optional. */
export async function encryptValue(key: CryptoKey, plaintext: string): Promise<EncryptedValue> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const bytes = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  return { ivB64: toBase64(iv), ciphertextB64: toBase64(ciphertext) };
}

export async function decryptValue(key: CryptoKey, { ivB64, ciphertextB64 }: EncryptedValue): Promise<string> {
  const iv = fromBase64(ivB64);
  const ciphertext = fromBase64(ciphertextB64);
  const plaintextBytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(plaintextBytes);
}
