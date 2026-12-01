import { describe, expect, it } from "vitest";
import { parseSetting, settingDefaults, settingSchemas, type SettingKey } from "../settings";

describe("settings", () => {
  it("defaults satisfy their own schemas", () => {
    for (const key of Object.keys(settingSchemas) as SettingKey[]) {
      expect(() => parseSetting(key, settingDefaults[key])).not.toThrow();
    }
  });
  it("rejects a VAT rate given as a percentage float", () => {
    expect(() => parseSetting("vat.rateBasisPoints", 8.1)).toThrow();
  });
});
