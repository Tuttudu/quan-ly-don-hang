// Xuất file Excel đúng mẫu import "Tạo đơn (địa chỉ mới)" của SPX Express.
// File mẫu: templates/spx-import-template.xlsx (tải từ tài khoản SPX).
import { openXlsx, readSheet, fillSheet } from './xlsx.js';
import { orderCode } from '../domain/orders.js';
import { fullAddress, isValidAddress, isValidPhone, normalizePhone, PROVINCES, wardsOf } from '../domain/address.js';
import { todayISO } from '../domain/format.js';

export const SPX_SHEET = 'Tạo đơn (địa chỉ mới)';

// Tiêu đề cột của mẫu (đúng từng chữ). Vị trí cột được dò từ hàng tiêu đề của file mẫu.
export const SPX_HEADERS = {
  code: '*Mã đơn hàng',
  name: '*Tên người nhận',
  phone: '*Số điện thoại',
  province: '*Tỉnh/Thành Phố',
  ward: '*Xã/Phường',
  address: '*Địa chỉ chi tiết',
  addressNote: 'Lưu ý về địa chỉ',
  postal: 'Mã bưu chính',
  product: '*Tên sản phẩm',
  qty: 'Số lượng (Thông tin bắt buộc khi chọn Giao hàng một phần & Thu COD)',
  price: 'Giá tiền (Thông tin bắt buộc khi chọn Giao hàng một phần & Thu COD)',
  weight: '*Tổng cân nặng bưu gửi (KG)',
  length: 'Chiều dài (CM)',
  width: 'Chiều rộng (CM)',
  height: 'Chiều cao (CM)',
  customerCode: 'Mã khách hàng',
  value: '*Giá trị đơn hàng',
  partial: '*Giao hàng một phần (Y/N)',
  allowTry: '*Cho phép thử hàng (Y/N)',
  allowView: '*Cho xem hàng, không cho thử (Y/N)',
  rejectFee: 'Thu phí từ chối nhận hàng (Y/N)',
  rejectFeeAmount: 'Phí từ chối nhận hàng cần thu',
  cod: '*Thu COD (Y/N)',
  codAmount: 'Số tiền COD',
  highValue: 'bưu gửi giá trị cao (Y/N)',
  payMethod: '*Hình thức thanh Toán',
  deliveryNote: 'Lưu ý giao hàng',
};

// Mẫu có ô chọn địa chỉ / kiểm tra dữ liệu tới khoảng dòng 496
export const SPX_MAX_ROWS = 490;

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Dò cột theo tiêu đề ở hàng 1 của sheet. Báo lỗi nếu mẫu đã đổi tiêu đề. */
export function spxColumns(files) {
  const header = readSheet(files, SPX_SHEET).find((r) => r.r === 1);
  if (!header) throw new Error(`Sheet "${SPX_SHEET}" không có hàng tiêu đề.`);
  const byText = new Map(Object.entries(header.cells).map(([col, v]) => [norm(v), col]));
  const cols = {};
  const missing = [];
  for (const [key, text] of Object.entries(SPX_HEADERS)) {
    const col = byText.get(norm(text));
    if (col) cols[key] = col;
    else missing.push(text);
  }
  if (missing.length) throw new Error(`File mẫu SPX đã đổi tiêu đề cột: ${missing.join('; ')}`);
  return cols;
}

/** Cân nặng bưu gửi (KG, 2 chữ số) = tổng cân nặng sản phẩm + bì đóng gói. null nếu thiếu cân nặng. */
export function parcelWeightKg(items, products, packagingGrams = 0) {
  let g = 0;
  for (const i of items) {
    const w = products.get(i.productId)?.weightGrams;
    if (!(w > 0)) return null;
    g += w * i.qty;
  }
  g += Math.max(0, Number(packagingGrams) || 0);
  return Math.max(Math.round(g / 10) / 100, 0.01);
}

/** Kiểm tra trước khi xuất. Trả về danh sách lỗi (chuỗi) của đơn; rỗng = hợp lệ. */
export function validateForSpx(view, products) {
  const errs = [];
  const s = view.order.ship || {};
  if (!s.name) errs.push('thiếu tên người nhận');
  if (!s.phone) errs.push('thiếu SĐT');
  else if (!isValidPhone(normalizePhone(s.phone))) errs.push(`SĐT "${s.phone}" không đủ 10 số`);
  if (!s.province) errs.push('thiếu tỉnh/thành');
  if (!s.ward) errs.push('thiếu phường/xã');
  else if (s.province && !isValidAddress(s.province, s.ward)) errs.push(`phường/xã "${s.ward}" không khớp danh sách SPX của "${s.province}"`);
  if (!s.street) errs.push('thiếu số nhà, đường');
  for (const i of view.items) {
    if (!(products.get(i.productId)?.weightGrams > 0)) errs.push(`sản phẩm "${i.productName}" chưa có cân nặng`);
  }
  if (!view.items.length) errs.push('đơn không có sản phẩm');
  return [...new Set(errs)];
}

function productName(i) {
  return [i.productName, i.productSpec].filter(Boolean).join(' – ');
}

/**
 * Dựng các dòng cho file SPX (theo khoá trong SPX_HEADERS).
 * Mỗi sản phẩm một dòng, lặp lại Mã đơn hàng. Dòng đầu ghi đủ thông tin người nhận và bưu gửi;
 * các dòng sau ghi Mã đơn, Tên SP, Số lượng, Giá tiền, Tổng cân nặng (cùng một số cho cả bưu gửi), như sheet "Ví dụ đơn mẫu".
 */
export function buildSpxRows(views, { products, settings, code = (v) => orderCode(v.order.id) }) {
  const spx = settings.spx;
  const rows = [];
  for (const v of views) {
    const s = v.order.ship || {};
    // gộp trùng tên sản phẩm trong cùng một đơn (SPX không cho trùng)
    const merged = new Map();
    for (const i of v.items) {
      const name = productName(i);
      const m = merged.get(name) || { name, qty: 0, amount: 0 };
      m.qty += i.qty;
      m.amount += i.qty * i.unitPrice;
      merged.set(name, m);
    }
    const weight = parcelWeightKg(v.items, products, settings.packagingGrams);
    const cod = v.totals.cod;
    let first = true;
    for (const m of merged.values()) {
      const row = { code: code(v), product: m.name, qty: m.qty, price: Math.round(m.amount / m.qty), weight };
      if (first) {
        Object.assign(row, {
          name: s.name,
          phone: normalizePhone(s.phone),
          province: s.province,
          ward: s.ward,
          address: fullAddress(s),
          value: Math.max(v.totals.subtotal - v.totals.discount, 0),
          partial: spx.partial,
          allowTry: spx.allowTry,
          allowView: spx.allowView,
          rejectFee: spx.rejectFee,
          cod: cod > 0 ? 'Y' : 'N',
          codAmount: cod > 0 ? cod : null,
          highValue: spx.highValue,
          payMethod: spx.payMethod,
          deliveryNote: v.order.shipNote || null,
        });
        first = false;
      }
      rows.push(row);
    }
  }
  return rows;
}

/** Tạo file .xlsx từ file mẫu. templateBytes: nội dung file mẫu (ArrayBuffer / Uint8Array). */
export function buildSpxWorkbook(templateBytes, views, opts) {
  const files = openXlsx(templateBytes);
  const cols = spxColumns(files);
  const rows = buildSpxRows(views, opts);
  if (rows.length > SPX_MAX_ROWS) throw new Error(`Quá nhiều dòng (${rows.length}). Mỗi file SPX tối đa ${SPX_MAX_ROWS} dòng sản phẩm — hãy chia thành nhiều lần xuất.`);
  const cellRows = rows.map((r) => {
    const out = {};
    for (const [k, v] of Object.entries(r)) {
      if (v === null || v === undefined || v === '') continue;
      // Mã đơn, SĐT luôn ghi dạng chữ (giữ số 0 đầu)
      out[cols[k]] = k === 'phone' || k === 'code' ? String(v) : v;
    }
    return out;
  });
  // Ô SĐT dùng định dạng chữ "@" (lấy từ ô Địa chỉ chi tiết của mẫu, vốn đã là "@")
  return fillSheet(templateBytes, SPX_SHEET, cellRows, { styles: { [cols.phone]: cols.address } });
}

export function spxFileName(date = new Date(), suffix = '') {
  return `SPX-tao-don-${todayISO(date)}${suffix}.xlsx`;
}

/** 3 đơn giả để thử import vào SPX: 1 đơn 1 SP, 1 đơn 2 SP, 1 đơn đã trả đủ (không thu COD). */
export function sampleSpxData() {
  const province = PROVINCES.find((p) => p.includes('Hồ Chí Minh')) || PROVINCES[0];
  const hanoi = PROVINCES.find((p) => p.includes('Hà Nội')) || PROVINCES[1];
  const prefer = (p, name) => (wardsOf(p).includes(name) ? name : wardsOf(p)[0]);
  const w1 = prefer(province, 'Phường Sài Gòn');
  const w2 = prefer(hanoi, 'Phường Hoàn Kiếm');
  const products = new Map([
    [1, { id: 1, name: 'Hàng thử A', spec: 'lọ 100 viên', weightGrams: 300 }],
    [2, { id: 2, name: 'Hàng thử B', spec: 'hộp 60 gói', weightGrams: 450 }],
  ]);
  const item = (productId, qty, unitPrice) => ({ productId, productName: products.get(productId).name, productSpec: products.get(productId).spec, qty, unitPrice });
  const mk = (n, ship, items, paid) => {
    const subtotal = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
    const total = subtotal + 30000;
    return {
      order: { id: n, ship, shipNote: n === 1 ? 'Gọi trước khi giao' : '', shippingFee: 30000, shippingPaidBy: 'customer' },
      items,
      totals: { subtotal, discount: 0, total, cod: Math.max(total - paid, 0) },
    };
  };
  const views = [
    mk(1, { name: 'Nguyễn Văn Thử', phone: '0901234567', street: '12 Nguyễn Du', ward: w1, province }, [item(1, 1, 450000)], 100000),
    mk(2, { name: 'Trần Thị Thử', phone: '0912345678', street: '34 Lê Lợi', ward: w1, province }, [item(1, 1, 450000), item(2, 2, 380000)], 300000),
    mk(3, { name: 'Lê Văn Thử', phone: '0987654321', street: '56 Hàng Bông', ward: w2, province: hanoi }, [item(2, 1, 380000)], 410000),
  ];
  return { views, products, code: (v) => `THU${String(v.order.id).padStart(3, '0')}` };
}

