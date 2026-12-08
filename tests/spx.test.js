import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { db } from '../src/lib/db/db.js';
import { createOrder, getOrderViews, getOrderView } from '../src/lib/domain/orders.js';
import { getSettings } from '../src/lib/domain/settings.js';
import { openXlsx, readSheet, readSharedStrings, sheetInfo } from '../src/lib/spx/xlsx.js';
import { buildSpxWorkbook, buildSpxRows, validateForSpx, parcelWeightKg, spxColumns, SPX_SHEET, SPX_HEADERS, sampleSpxData } from '../src/lib/spx/export.js';
import { PROVINCES, wardsOf, isValidAddress, normalizePhone } from '../src/lib/domain/address.js';
import { strFromU8 } from 'fflate';
import { resetDb, seedBasic } from './helpers.js';

const TEMPLATE = readFileSync(new URL('../templates/spx-import-template.xlsx', import.meta.url));

function rowsOf(bytes) {
  const files = openXlsx(bytes);
  return { files, rows: readSheet(files, SPX_SHEET) };
}

describe('file mẫu SPX', () => {
  it('đọc đủ tiêu đề, đúng thứ tự cột A → AA', () => {
    const cols = spxColumns(openXlsx(TEMPLATE));
    expect(Object.values(cols)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA']);
    expect(Object.keys(cols)).toEqual(Object.keys(SPX_HEADERS));
  });

  it('danh sách địa chỉ nhúng trong app khớp với sheet State_list(2) / City_list(2)', () => {
    const files = openXlsx(TEMPLATE);
    const states = readSheet(files, 'State_list(2)').filter((r) => r.r > 1).map((r) => r.cells.A.trim());
    expect([...PROVINCES].sort()).toEqual([...states].sort());
    const city = readSheet(files, 'City_list(2)').filter((r) => r.r > 1);
    expect(PROVINCES.reduce((s, p) => s + wardsOf(p).length, 0)).toBe(city.length);
    for (const r of city.slice(0, 200)) expect(isValidAddress(r.cells.A.trim(), r.cells.B.trim())).toBe(true);
  });
});

describe('xuất Excel SPX', () => {
  beforeEach(resetDb);

  async function seedExport() {
    const s = await seedBasic();
    // đơn 2 sản phẩm, cọc 200k, ship khách trả 30k
    const a = await createOrder({
      customerId: s.customerId,
      items: [{ productId: s.omega, qty: 2, unitPrice: 350000, fromStockQty: 2 }, { productId: s.vitD, qty: 1, unitPrice: 250000 }],
      shippingFee: 30000,
      shipNote: 'Giao giờ hành chính',
      payment: { amount: 200000, kind: 'deposit' },
    });
    // đơn trả đủ → không thu COD
    const b = await createOrder({ customerId: s.customer2, items: [{ productId: s.vitD, qty: 1, unitPrice: 250000 }], payment: { amount: 250000, kind: 'payment' } });
    return { s, a, b };
  }

  it('mỗi sản phẩm một dòng, lặp Mã đơn; dòng sau có cân nặng tổng của bưu gửi', async () => {
    const { a, b } = await seedExport();
    const views = await getOrderViews((o) => [a, b].includes(o.id));
    views.sort((x, y) => x.order.id - y.order.id);
    const products = new Map((await db.products.toArray()).map((p) => [p.id, p]));
    const settings = await getSettings();
    const bytes = buildSpxWorkbook(TEMPLATE, views, { products, settings });
    const { files, rows } = rowsOf(bytes);
    const data = rows.filter((r) => r.r >= 2 && r.cells.A !== undefined);
    expect(data.map((r) => r.r)).toEqual([2, 3, 4]);
    const [r1, r2, r3] = data.map((r) => r.cells);

    // dòng 1: đủ thông tin
    expect(r1).toMatchObject({
      A: 'DH0001', B: 'Chị Lan', C: '0901234567', D: 'Thành phố Hồ Chí Minh', E: 'Phường Sài Gòn',
      F: '12 Nguyễn Du, Phường Sài Gòn, Thành phố Hồ Chí Minh', I: 'Omega 3 – lọ 120 viên', J: 2, K: 350000,
      L: 0.9, // 2×300g + 200g + 100g bì
      Q: 950000, R: 'N', S: 'N', T: 'Y', U: 'N', W: 'Y', X: 980000 - 200000, Y: 'N', Z: 'Người gửi trả', AA: 'Giao giờ hành chính',
    });
    // dòng 2: chỉ mã đơn, sản phẩm, SL, giá, cân nặng tổng
    expect(r2).toEqual(expect.objectContaining({ A: 'DH0001', I: 'Vitamin D3 – lọ 300 viên', J: 1, K: 250000, L: 0.9 }));
    expect(r2.B).toBeUndefined();
    expect(r2.W).toBeUndefined();
    // đơn trả đủ: Thu COD = N, không có số tiền COD
    expect(r3).toMatchObject({ A: 'DH0002', C: '0912000111', W: 'N', L: 0.3 });
    expect(r3.X).toBeUndefined();

    // SĐT là ô chữ (shared string) với định dạng "@", không phải số
    const { path } = sheetInfo(files, SPX_SHEET);
    const xml = strFromU8(files[path]);
    const c2 = xml.match(/<c r="C2"[^>]*>/)[0];
    expect(c2).toContain('t="s"');
    expect(c2).toMatch(/s="18"/);
    // sheet địa chỉ mới mở mặc định; các sheet khác giữ nguyên
    expect(strFromU8(files['xl/workbook.xml'])).toMatch(/activeTab="1"/);
    const orig = openXlsx(TEMPLATE);
    for (const name of ['xl/worksheets/sheet3.xml', 'xl/worksheets/sheet5.xml', 'xl/worksheets/sheet6.xml', 'xl/media/image1.png', 'xl/comments2.xml', 'xl/styles.xml']) {
      expect(files[name], name).toEqual(orig[name]);
    }
    // ô chọn địa chỉ, công thức kiểm tra của SPX vẫn còn
    expect(xml).toContain("OFFSET('City_list(2)'!$B$1");
    expect(xml).toMatch(/<c r="AB2"[^>]*><f /);
    // tiêu đề giữ nguyên
    expect(rows.find((r) => r.r === 1).cells).toEqual(readSheet(orig, SPX_SHEET).find((r) => r.r === 1).cells);
    expect(readSharedStrings(files).length).toBeGreaterThan(readSharedStrings(orig).length);
  });

  it('ship mình trả: COD không gồm ship; giảm giá trừ vào Giá trị đơn hàng', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.vitD, qty: 2, unitPrice: 250000 }], discount: 50000, shippingFee: 30000, shippingPaidBy: 'me' });
    const v = await getOrderView(id);
    const rows = buildSpxRows([v], { products: new Map((await db.products.toArray()).map((p) => [p.id, p])), settings: await getSettings() });
    expect(rows[0]).toMatchObject({ value: 450000, cod: 'Y', codAmount: 450000 });
  });

  it('gộp sản phẩm trùng tên trong một đơn', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.vitD, qty: 1, unitPrice: 250000 }, { productId: s.vitD, qty: 2, unitPrice: 220000 }] });
    const rows = buildSpxRows([await getOrderView(id)], { products: new Map((await db.products.toArray()).map((p) => [p.id, p])), settings: await getSettings() });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ qty: 3, price: 230000 });
  });

  it('kiểm tra trước khi xuất: báo thiếu SĐT, địa chỉ, cân nặng', async () => {
    const s = await seedBasic();
    await db.products.update(s.vitD, { weightGrams: null });
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.vitD, qty: 1, unitPrice: 1 }], ship: { name: 'X', phone: '12345', street: '', ward: 'Phường Không Có', province: 'Thành phố Hồ Chí Minh' } });
    const errs = validateForSpx(await getOrderView(id), new Map((await db.products.toArray()).map((p) => [p.id, p])));
    expect(errs.join(' | ')).toMatch(/SĐT "12345"/);
    expect(errs.join(' | ')).toMatch(/không khớp danh sách SPX/);
    expect(errs.join(' | ')).toMatch(/thiếu số nhà/);
    expect(errs.join(' | ')).toMatch(/chưa có cân nặng/);
  });

  it('cân nặng tính bằng KG, cộng bì', () => {
    const products = new Map([[1, { weightGrams: 333 }]]);
    expect(parcelWeightKg([{ productId: 1, qty: 3 }], products, 100)).toBe(1.1);
    expect(parcelWeightKg([{ productId: 2, qty: 1 }], products, 100)).toBe(null);
  });

  it('SĐT: +84 → 0', () => {
    expect(normalizePhone('+84 912 000 111')).toBe('0912000111');
    expect(normalizePhone('0901.234.567')).toBe('0901234567');
  });

  it('file thử: 3 đơn giả (1 SP, 2 SP, trả đủ không COD)', async () => {
    const sample = sampleSpxData();
    const bytes = buildSpxWorkbook(TEMPLATE, sample.views, { products: sample.products, settings: await getSettings(), code: sample.code });
    const data = rowsOf(bytes).rows.filter((r) => r.r >= 2 && r.cells.A !== undefined).map((r) => r.cells);
    expect(data.map((c) => c.A)).toEqual(['THU001', 'THU002', 'THU002', 'THU003']);
    expect(data.map((c) => c.W)).toEqual(['Y', 'Y', undefined, 'N']);
    expect(data[1].L).toBe(data[2].L);
    for (const c of [data[0], data[1], data[3]]) expect(isValidAddress(c.D, c.E)).toBe(true);
  });
});
