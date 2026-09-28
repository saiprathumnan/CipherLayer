// CipherLayer.md §22: reverse mapping (decrypting a token back to its
// original value for local display) must be opt-in, off by default — "the
// safest default is to leave the response pseudonymized."

export interface CipherLayerSettings {
  reverseMappingEnabled: boolean;
}

const DEFAULTS: CipherLayerSettings = { reverseMappingEnabled: false };
const STORAGE_KEY = "cipherlayer-settings";

export async function getSettings(): Promise<CipherLayerSettings> {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return { ...DEFAULTS, ...(result[STORAGE_KEY] as Partial<CipherLayerSettings> | undefined) };
}

export async function updateSettings(patch: Partial<CipherLayerSettings>): Promise<CipherLayerSettings> {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  return next;
}
