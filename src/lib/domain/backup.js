// Sao lưu / khôi phục toàn bộ dữ liệu ra file JSON.
import Dexie from 'dexie';
import { db } from '../db/db.js';
import { SCHEMA_VERSION, TABLES } from '../db/schema.js';
import { applyMigrations } from '../db/migrations.js';
import { todayISO, daysBetween, formatDate } from './format.js';
import { getMeta, setMeta } from './settings.js';

export const APP_ID = 'quan-ly-don-hang';
// Mô hình dữ liệu SPEC-v2. Bản sao lưu của bản cũ (kho theo lô, chuyến hàng) không khôi phục được.
export const DATA_MODEL = 2;

export async function exportBackup(now = new Date()) {
  const data = {};
  await db.transaction('r', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) data[t] = await db.table(t).toArray();
  });
  return { app: APP_ID, dataModel: DATA_MODEL, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), data };
}

export function backupFileName(date = new Date()) {
  return `donhang-backup-${todayISO(date)}.json`;
}

export function serializeBackup(backup) {
  return JSON.stringify(backup);
}

/** Đọc & kiểm tra file sao lưu. Trả về { backup, summary }. Ném lỗi tiếng Việt dễ hiểu. */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('File không phải JSON hợp lệ.');
  }
  if (!obj || obj.app !== APP_ID || typeof obj.data !== 'object' || obj.data === null)
    throw new Error('File này không phải bản sao lưu của app Quản lý đơn hàng.');
  if (obj.dataModel !== DATA_MODEL)
    throw new Error('Đây là bản sao lưu của phiên bản app cũ (trước khi đơn giản hoá), không khôi phục được vào bản này.');
  const v = Number(obj.schemaVersion);
  if (!Number.isInteger(v) || v < 1) throw new Error('File sao lưu thiếu schemaVersion.');
  if (v > SCHEMA_VERSION) throw new Error('File sao lưu được tạo từ phiên bản app mới hơn. Hãy cập nhật app rồi thử lại.');
  for (const [t, rows] of Object.entries(obj.data)) {
    if (!Array.isArray(rows)) throw new Error(`Dữ liệu bảng "${t}" bị hỏng.`);
  }
  const count = (t) => (obj.data[t] || []).length;
  return {
    backup: obj,
    summary: {
      exportedAt: obj.exportedAt,
      exportedDate: obj.exportedAt ? formatDate(todayISO(new Date(obj.exportedAt))) : '',
      schemaVersion: v,
      orders: count('orders'),
      customers: count('customers'),
      products: count('products'),
      batches: count('batches'),
      payments: count('payments'),
    },
  };
}

// Bản an toàn: chụp dữ liệu hiện tại vào một CSDL riêng ngay trước khi khôi phục,
// để có thể "Hoàn tác" nếu chọn nhầm file.
const safetyDb = new Dexie('donhang-safety');
safetyDb.version(1).stores({ snapshots: '++id, takenAt' });

export async function getSafetySnapshotInfo() {
  const snap = await safetyDb.snapshots.orderBy('takenAt').last();
  return snap ? { takenAt: snap.takenAt, orders: snap.backup.data.orders?.length || 0 } : null;
}

/** Ghi đè toàn bộ dữ liệu bằng bản sao lưu (đã qua parseBackup). */
export async function restoreBackup(backup, { keepSafetyCopy = true } = {}) {
  if (keepSafetyCopy) {
    const current = await exportBackup();
    await safetyDb.transaction('rw', safetyDb.snapshots, async () => {
      await safetyDb.snapshots.clear();
      await safetyDb.snapshots.add({ takenAt: Date.now(), backup: current });
    });
  }
  // Sao chép thành object thuần (phòng khi nhận vào object bị bọc proxy từ giao diện — IndexedDB không lưu được proxy).
  const plain = JSON.parse(JSON.stringify(backup.data));
  const data = applyMigrations(plain, Number(backup.schemaVersion), SCHEMA_VERSION);
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear();
      const rows = data[t] || [];
      if (rows.length) await db.table(t).bulkAdd(rows);
    }
    await db.meta.put({ key: 'schemaVersion', value: SCHEMA_VERSION });
    if (backup.exportedAt) await db.meta.put({ key: 'lastBackupAt', value: new Date(backup.exportedAt).getTime() });
  });
}

/** Hoàn tác lần khôi phục gần nhất (đưa dữ liệu về như trước khi khôi phục). */
export async function undoLastRestore() {
  const snap = await safetyDb.snapshots.orderBy('takenAt').last();
  if (!snap) throw new Error('Không có bản để hoàn tác.');
  await restoreBackup(snap.backup, { keepSafetyCopy: false });
  await safetyDb.snapshots.clear();
}

export async function markBackupDone(ms = Date.now()) {
  await setMeta('lastBackupAt', ms);
}

export async function backupStatus(reminderDays = 7, today = todayISO()) {
  const last = await getMeta('lastBackupAt', null);
  const hasData = (await db.orders.count()) + (await db.customers.count()) + (await db.products.count()) > 0;
  if (!last) return { lastBackupAt: null, daysSince: null, overdue: hasData };
  const daysSince = daysBetween(todayISO(new Date(last)), today);
  return { lastBackupAt: last, daysSince, overdue: hasData && daysSince > reminderDays };
}

/** Tải file xuống bằng thẻ <a download>. */
export function downloadText(text, filename, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Chia sẻ file bằng Web Share API (iPhone: Lưu vào Tệp / iCloud Drive / Zalo...).
 * Nếu trình duyệt không hỗ trợ hoặc chia sẻ lỗi → tự chuyển sang tải file xuống.
 * Người dùng bấm Huỷ trong bảng chia sẻ → trả về 'cancelled', không tải.
 * Lưu ý: hàm này phải được gọi NGAY trong sự kiện bấm nút (không await việc khác trước),
 * nếu không iOS sẽ từ chối với lỗi NotAllowedError.
 */
export async function shareOrDownload(text, filename, type = 'application/json') {
  let file = null;
  try {
    file = new File([text], filename, { type });
  } catch {
    file = null;
  }
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      console.warn('Chia sẻ thất bại, chuyển sang tải xuống:', e);
    }
  }
  downloadText(text, filename, type);
  return 'downloaded';
}
