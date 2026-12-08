// Định dạng tiền, ngày, tìm kiếm tiếng Việt.

/** 1250000 → "1.250.000 ₫" */
export function formatVnd(n) {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '-' : '';
  return sign + groupDigits(Math.abs(v)) + ' ₫';
}

/** 1250000 → "1.250.000" (dùng trong ô nhập) */
export function groupDigits(n) {
  return String(Math.trunc(Math.abs(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** "1.250.000 ₫" / "1250000" / "1,250,000" → 1250000. Rỗng → 0. Hỗ trợ dấu âm ở đầu. */
export function parseMoney(str) {
  if (typeof str === 'number') return Math.round(str);
  const s = String(str ?? '').trim();
  const neg = s.startsWith('-');
  const digits = s.replace(/\D/g, '');
  if (!digits) return 0;
  const v = parseInt(digits, 10);
  return neg ? -v : v;
}

/** USD lưu theo cent: 1250 → "$12.50" */
export function formatUsd(cents) {
  const v = (Number(cents) || 0) / 100;
  return '$' + v.toFixed(2);
}

/** "12.5" / "12,50" → 1250 cent */
export function parseUsdToCents(str) {
  const s = String(str ?? '').trim().replace(',', '.');
  const v = parseFloat(s);
  return Number.isFinite(v) ? Math.round(v * 100) : 0;
}

const pad = (n) => String(n).padStart(2, '0');

/** Ngày hôm nay theo giờ máy: "yyyy-mm-dd" */
export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-12-08" → "08/12/2026" */
export function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  if (!y || !m || !d) return '';
  return `${d}/${m}/${y}`;
}

/** Mili-giây → "08/12/2026 14:05" */
export function formatDateTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "08/12/2026" → "2026-12-08" (null nếu sai) */
export function parseDateVN(str) {
  const m = String(str ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m.map(Number);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

function isoToUTC(iso) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Số ngày từ a đến b (b − a), theo ngày lịch. */
export function daysBetween(aIso, bIso) {
  return Math.round((isoToUTC(bIso) - isoToUTC(aIso)) / 86400000);
}

export function addDays(iso, n) {
  const t = new Date(isoToUTC(iso) + n * 86400000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Ngày cuối tháng: (2026, 2) → "2026-02-28". Tháng tính từ 1. */
export function endOfMonth(year, month) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(last)}`;
}

/** "2027-05-31" → "05/2027" */
export function formatMonthYear(iso) {
  if (!iso) return '';
  const [y, m] = iso.split('-');
  return `${m}/${y}`;
}

/** Bỏ dấu tiếng Việt, chữ thường — để tìm kiếm không phân biệt dấu. */
export function normalizeText(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function matchesSearch(haystackParts, query) {
  const q = normalizeText(query);
  if (!q) return true;
  const hay = normalizeText(haystackParts.filter(Boolean).join(' '));
  return q.split(/\s+/).every((w) => hay.includes(w));
}
