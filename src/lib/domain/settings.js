import { db } from '../db/db.js';

// Giá trị hợp lệ lấy từ sheet "Hướng dẫn tạo đơn" của file mẫu SPX
export const SPX_YN = ['Y', 'N'];
export const SPX_PAY_METHODS = ['Người gửi trả', 'Người nhận trả'];

export const DEFAULT_SPX = {
  partial: 'N', // *Giao hàng một phần
  allowTry: 'N', // *Cho phép thử hàng
  allowView: 'Y', // *Cho xem hàng, không cho thử
  rejectFee: 'N', // Thu phí từ chối nhận hàng
  highValue: 'N', // bưu gửi giá trị cao
  payMethod: 'Người gửi trả', // *Hình thức thanh Toán
};

export const DEFAULT_SETTINGS = {
  depositPerItem: 100000, // tiền cọc mặc định cho mỗi sản phẩm
  defaultExchangeRate: 25500,
  packagingGrams: 100, // khối lượng bì đóng gói cộng vào cân nặng bưu gửi
  defaultShippingFee: 0, // phí ship SPX gợi ý khi lên đơn
  defaultShippingPaidBy: 'customer',
  backupReminderDays: 7,
  spx: DEFAULT_SPX,
};

export async function getMeta(key, fallback = null) {
  const row = await db.meta.get(key);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  await db.meta.put({ key, value });
}

export async function getSettings() {
  const saved = await getMeta('settings', {});
  return { ...DEFAULT_SETTINGS, ...saved, spx: { ...DEFAULT_SPX, ...(saved.spx || {}) } };
}

/** Chuẩn hoá cài đặt SPX theo luật của file mẫu. */
export function normalizeSpx(spx) {
  const yn = (v, d) => (SPX_YN.includes(v) ? v : d);
  const out = {
    partial: yn(spx.partial, 'N'),
    allowTry: yn(spx.allowTry, 'N'),
    allowView: yn(spx.allowView, 'Y'),
    rejectFee: yn(spx.rejectFee, 'N'),
    highValue: yn(spx.highValue, 'N'),
    payMethod: SPX_PAY_METHODS.includes(spx.payMethod) ? spx.payMethod : 'Người gửi trả',
  };
  // Hướng dẫn SPX: chọn Thử hàng hoặc Giao hàng một phần thì phải chọn Cho xem hàng
  if (out.allowTry === 'Y' || out.partial === 'Y') out.allowView = 'Y';
  return out;
}

export async function saveSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  next.spx = normalizeSpx({ ...cur.spx, ...(patch.spx || {}) });
  await setMeta('settings', next);
}
