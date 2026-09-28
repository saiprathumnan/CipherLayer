import { beforeEach, describe, expect, it } from "vitest";
import { installFakeChromeStorage } from "./testUtils/fakeChromeStorage";
import { getEntry, putEntry, type VaultEntry } from "./store";

beforeEach(() => {
  installFakeChromeStorage();
});

function sampleEntry(): VaultEntry {
  return {
    version: 1,
    type: "PAN",
    createdAt: new Date().toISOString(),
    ivB64: "AAAAAAAAAAAAAAAA",
    ciphertextB64: "ZmFrZS1jaXBoZXJ0ZXh0"
  };
}

describe("vault store", () => {
  it("returns undefined for an entry that doesn't exist", async () => {
    expect(await getEntry("PAN", "abc123")).toBeUndefined();
  });

  it("round-trips a put entry through get", async () => {
    const entry = sampleEntry();
    await putEntry("PAN", "abc123", entry);
    expect(await getEntry("PAN", "abc123")).toEqual(entry);
  });

  it("keys entries by type + suffix, so the same suffix under a different type doesn't collide", async () => {
    const panEntry = sampleEntry();
    const aadhaarEntry = { ...sampleEntry(), type: "AADHAAR" as const };

    await putEntry("PAN", "abc123", panEntry);
    await putEntry("AADHAAR", "abc123", aadhaarEntry);

    expect(await getEntry("PAN", "abc123")).toEqual(panEntry);
    expect(await getEntry("AADHAAR", "abc123")).toEqual(aadhaarEntry);
  });
});
