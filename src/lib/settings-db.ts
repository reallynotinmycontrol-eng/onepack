import "server-only";
import { db } from "@/lib/db";
import { parseSetting, settingDefaults, type SettingKey, type SettingValue } from "@/lib/settings";

/** Read a setting from the database, falling back to its default if missing or invalid. */
export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const row = await db.setting.findUnique({ where: { key } });
  if (!row) return settingDefaults[key];
  try {
    return parseSetting(key, row.value);
  } catch {
    return settingDefaults[key];
  }
}
