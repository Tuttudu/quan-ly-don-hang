import { db } from '../db/db.js';

export const DEFAULT_SETTINGS = {
  defaultExchangeRate: 25500,
  shipPerKg: 0, // phí ship Mỹ → VN ước tính (VND/kg), dùng cho giá vốn tạm tính của dòng mua hộ
  staleDays: 30,
  expiryWarnDays: 90,
  defaultCarrier: 'Gia Phát',
  backupReminderDays: 7,
};

export async function getMeta(key, fallback = null) {
  const row = await db.meta.get(key);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  await db.meta.put({ key, value });
}

export async function getSettings() {
  return { ...DEFAULT_SETTINGS, ...(await getMeta('settings', {})) };
}

export async function saveSettings(patch) {
  const cur = await getSettings();
  await setMeta('settings', { ...cur, ...patch });
}
