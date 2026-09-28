import { beforeEach, describe, expect, it } from "vitest";
import { installFakeChromeStorage } from "./testUtils/fakeChromeStorage";
import { getSettings, updateSettings } from "./settings";

beforeEach(() => {
  installFakeChromeStorage();
});

describe("vault settings", () => {
  it("defaults reverseMappingEnabled to false (CipherLayer.md §22: opt-in, off by default)", async () => {
    expect((await getSettings()).reverseMappingEnabled).toBe(false);
  });

  it("persists an update and reflects it on subsequent reads", async () => {
    await updateSettings({ reverseMappingEnabled: true });
    expect((await getSettings()).reverseMappingEnabled).toBe(true);
  });

  it("update merges with existing settings rather than replacing them", async () => {
    await updateSettings({ reverseMappingEnabled: true });
    const result = await updateSettings({});
    expect(result.reverseMappingEnabled).toBe(true);
  });
});
