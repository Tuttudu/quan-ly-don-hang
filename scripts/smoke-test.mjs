// Chạy thử toàn bộ luồng chính trên Chromium giả lập iPhone, gồm cả chế độ offline.
// Cách chạy:  npm run build && npx vite preview --port 4173   (cửa sổ 1)
//             node scripts/smoke-test.mjs [thư-mục-ảnh]        (cửa sổ 2)
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const SHOTS = process.argv[2] || 'test-results/shots';
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

let n = 0;
const shot = (name) => page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png` });
const step = (s) => console.log('•', s);
const tapText = (t) => page.getByRole('button', { name: t, exact: false }).first().click();
const expectText = async (t) => {
  await page.getByText(t, { exact: false }).first().waitFor({ timeout: 5000 });
};
async function fillMoney(locator, v) {
  await locator.fill('');
  await locator.pressSequentially(String(v));
}

step('Mở app');
await page.goto(BASE);
await expectText('Đơn hàng');
await expectText('Đang mở trong trình duyệt');
await shot('trang-chinh-trong');

step('Thêm sản phẩm');
await page.goto(BASE + '#/products/new');
await page.getByLabel('Tên sản phẩm *').fill('Omega-3 Fish Oil');
await page.getByLabel('Thương hiệu').fill('Kirkland');
await page.getByLabel('Quy cách').fill('lọ 400 viên');
await fillMoney(page.locator('.field', { hasText: 'Giá bán mặc định' }).locator('input'), 650000);
await shot('them-san-pham');
await tapText('Lưu');
await expectText('Omega-3 Fish Oil');

step('Nhập 2 lô kho (lô cũ 3 cái giá 400k, lô mới 5 cái giá 450k)');
for (const [qty, cost, date, month] of [[3, 400000, '2026-10-01', '5'], [5, 450000, '2026-11-20', '']]) {
  await page.goto(BASE + '#/inventory/new-lot');
  await tapText('Chọn sản phẩm');
  await page.getByRole('dialog').getByRole('button', { name: /Omega-3/ }).click();
  await page.getByLabel('Số lượng').fill(String(qty));
  await page.getByLabel('Số lượng').blur();
  await fillMoney(page.locator('.field', { hasText: 'Giá vốn mỗi đơn vị' }).locator('input'), cost);
  await page.locator('.field', { hasText: 'Ngày vào kho' }).locator('input[type=date]').fill(date);
  if (month) {
    await page.getByLabel('Tháng').selectOption(month);
    await page.getByLabel('Năm').selectOption('2027');
  }
  if (n < 4) await shot('nhap-lo');
  await tapText('Nhập kho');
  await expectText('Các lô');
}
await shot('kho-san-pham');
await page.goto(BASE + '#/inventory');
await expectText('3.450.000 ₫'); // 3×400k + 5×450k
await shot('kho');

step('Tạo đơn: khách mới, 4 lọ, khách trả 1.000.000');
await page.goto(BASE + '#/orders/new');
await tapText('Chọn khách');
await page.getByRole('dialog').getByPlaceholder('Tên hoặc số điện thoại').fill('Chị Hồng');
await page.getByRole('dialog').getByRole('button', { name: /Thêm khách mới/ }).click();
await page.getByLabel('Số điện thoại').fill('0909123456');
await page.getByRole('dialog').getByRole('button', { name: 'Lưu & chọn' }).click();
await tapText('Thêm sản phẩm');
await page.getByRole('dialog').getByRole('button', { name: /Omega-3/ }).click();
await page.getByRole('button', { name: 'Tăng' }).click();
await page.getByRole('button', { name: 'Tăng' }).click();
await page.getByRole('button', { name: 'Tăng' }).click();
await expectText('2.600.000 ₫');
const payInput = page.getByLabel('Số tiền khách đã trả');
if ((await payInput.inputValue()) !== '2.600.000') throw new Error('Ô Khách đã trả không điền sẵn bằng tổng tiền');
await fillMoney(payInput, 1000000);
await expectText('Còn thiếu 1.600.000 ₫');
await shot('tao-don');
await tapText('Tạo đơn');
await expectText('Còn phải thu');
await expectText('1.600.000 ₫');
// giá vốn FIFO = 3×400k + 1×450k = 1.650.000 → lời 950.000
await expectText('1.650.000 ₫');
await expectText('950.000 ₫');
await shot('chi-tiet-don');

step('Đánh dấu đã giao');
await tapText('Đã giao');
await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận đã giao' }).click();
await expectText('Giao ');
await page.goto(BASE + '#/unpaid');
await expectText('Chị Hồng');
await shot('chua-thu-tien');

step('Thu nợ gộp có xem trước');
await page.goto(BASE + '#/customers');
await page.getByRole('button', { name: /Chị Hồng/ }).click();
await expectText('Còn nợ (đã giao)');
await shot('khach');
await tapText('Thu nợ gộp');
await fillMoney(page.locator('.field', { hasText: 'Khách đưa' }).locator('input'), 600000);
await expectText('Tổng chia vào đơn');
await shot('thu-no-gop');
await tapText('Ghi 600.000');
await expectText('1.000.000 ₫'); // còn nợ

step('Mua hộ: cài đặt tỷ giá 25.000, phí ship 300.000/kg');
await page.goto(BASE + '#/settings');
await fillMoney(page.locator('.field', { hasText: 'Tỷ giá USD' }).locator('input'), 25000);
await fillMoney(page.locator('.field', { hasText: 'Phí ship ước tính' }).locator('input'), 300000);
await tapText('Lưu cài đặt');
await expectText('Đã lưu cài đặt');

step('Mua hộ: thêm Collagen (300g, $20, kho 1) và Vitamin D3 ($10, chưa có cân nặng, hết hàng)');
for (const [name, usd, grams, price] of [['Collagen Peptides', '20', '300', 900000], ['Vitamin D3', '10', '', 300000]]) {
  await page.goto(BASE + '#/products/new');
  await page.getByLabel('Tên sản phẩm *').fill(name);
  await fillMoney(page.locator('.field', { hasText: 'Giá bán mặc định' }).locator('input'), price);
  await page.getByLabel('Giá mua tham khảo (USD)').fill(usd);
  if (grams) await page.getByLabel('Cân nặng (gram)').fill(grams);
  await tapText('Lưu');
  await expectText(name);
}
await page.goto(BASE + '#/inventory/new-lot');
await tapText('Chọn sản phẩm');
await page.getByRole('dialog').getByRole('button', { name: /Collagen/ }).click();
await page.getByLabel('Số lượng').fill('1');
await page.getByLabel('Số lượng').blur();
await fillMoney(page.locator('.field', { hasText: 'Giá vốn mỗi đơn vị' }).locator('input'), 500000);
await tapText('Nhập kho');
await expectText('Các lô');

step('Mua hộ: tạo đơn — Collagen ×3 (kho còn 1 → tách), Vitamin D3 hết hàng → tự Mua hộ');
await page.goto(BASE + '#/orders/new');
await tapText('Chọn khách');
await page.getByRole('dialog').getByRole('button', { name: /Chị Hồng/ }).click();
await tapText('Thêm sản phẩm');
await expectText('Hết hàng · sẽ mua hộ');
await page.getByRole('dialog').getByRole('button', { name: /Collagen/ }).click();
await page.getByRole('button', { name: 'Tăng' }).first().click();
await expectText('Kho không đủ hàng');
await shot('mua-ho-hoi-tach');
await page.getByRole('dialog').getByRole('button', { name: 'Lấy 1 từ kho + mua hộ 1?' }).click();
await page.getByRole('button', { name: 'Tăng' }).nth(1).click(); // dòng mua hộ: 1 → 2
await tapText('Thêm sản phẩm');
await page.getByRole('dialog').getByRole('button', { name: /Vitamin D3/ }).click();
await expectText('chưa tính ship');
// Collagen: $20 × 25.000 + 0,3kg × 300.000 = 590.000
await expectText('590.000 ₫');
await expectText('Lời (tạm tính)');
const proxyPay = page.getByLabel('Số tiền khách đã trả');
if ((await proxyPay.inputValue()) !== '') throw new Error('Đơn mua hộ: ô tiền khách trả phải để trống');
await fillMoney(proxyPay, 500000);
await shot('mua-ho-tao-don');
await tapText('Tạo đơn');
await expectText('Đã cọc');
await expectText('tạm tính');
await shot('mua-ho-chi-tiet');
const proxyOrderUrl = page.url();

step('Mua hộ: lọc "Mua hộ chưa đặt mua", copy danh sách');
await page.goto(BASE + '#/orders');
await tapText('Mua hộ chưa đặt mua');
await expectText('Cần mua');
await tapText('Copy danh sách');
await expectText('Đã copy danh sách cần mua');
const clip = await page.evaluate(() => navigator.clipboard.readText());
console.log('  ' + clip.replace(/\n/g, '\n  '));
if (!clip.includes('Collagen Peptides: 2 (~$40.00)') || !clip.includes('Vitamin D3: 1 (~$10.00)') || !clip.includes('Tiền ước tính: ~$50.00'))
  throw new Error('Văn bản "Cần mua" không đúng');
await shot('mua-ho-can-mua');

step('Mua hộ: đánh dấu đã đặt mua (có ô tích)');
await tapText('Đánh dấu đã đặt mua');
await expectText('Bỏ tích những đơn');
await shot('mua-ho-danh-dau');
await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận 1 đơn' }).click();
await expectText('Đã chuyển 1 đơn');

step('Mua hộ: Đang về → Đã về (nhập giá vốn thật cho Collagen)');
await page.goto(proxyOrderUrl);
await expectText('Đã đặt mua');
await page.getByRole('button', { name: 'Đang về' }).first().click();
await expectText('Đã chuyển sang Đang về');
await page.getByRole('button', { name: 'Đã về' }).first().click();
await expectText('Hàng đã về');
await fillMoney(page.getByLabel('Giá vốn thật mỗi cái — Collagen Peptides'), 560000);
await shot('mua-ho-da-ve');
await tapText('Xác nhận đã về');
await expectText('đã ghi giá vốn thật cho 1 dòng');
await expectText('Giá vốn thật 560.000 ₫/cái');
await shot('mua-ho-gia-von-that');
await page.goto(BASE + '#/orders');
await tapText('Đang xử lý'); // trả bộ lọc về mặc định (bộ lọc được nhớ trong phiên)

step('Sao lưu (tải xuống)');
await page.goto(BASE + '#/backup');
await expectText('Sẽ lưu');
const dlPromise = page.waitForEvent('download');
await tapText('Tải file xuống');
const dl = await dlPromise;
const backupPath = `${SHOTS}/${dl.suggestedFilename()}`;
await dl.saveAs(backupPath);
console.log('  file:', dl.suggestedFilename());
const backup = JSON.parse(readFileSync(backupPath, 'utf8'));
await shot('sao-luu');

step('Xoá sạch dữ liệu rồi khôi phục');
await page.evaluate(() => new Promise((res) => { const r = indexedDB.deleteDatabase('donhang'); r.onsuccess = r.onerror = r.onblocked = res; }));
await page.reload();
await page.goto(BASE + '#/orders');
await page.locator('.empty').waitFor();
await page.goto(BASE + '#/backup');
await page.locator('input[type=file]').setInputFiles(backupPath);
await expectText('Khôi phục từ file này?');
await shot('khoi-phuc-xac-nhan');
await tapText('Ghi đè & khôi phục');
await expectText('Đã khôi phục');
const counts = await page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('donhang'); r.onsuccess = () => res(r.result); });
  const out = {};
  for (const t of db.objectStoreNames) {
    out[t] = await new Promise((res) => { const r = db.transaction(t).objectStore(t).count(); r.onsuccess = () => res(r.result); });
  }
  db.close();
  return out;
});
for (const [t, rows] of Object.entries(backup.data)) {
  if (t === 'meta') continue;
  if (counts[t] !== rows.length) throw new Error(`Bảng ${t}: khôi phục ${counts[t]} ≠ sao lưu ${rows.length}`);
}
console.log('  số bản ghi khớp:', JSON.stringify(counts));

step('Offline: tắt mạng, tải lại trang');
await page.goto(BASE + '#/orders');
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload(); // để service worker điều khiển trang
await page.waitForFunction(() => !!navigator.serviceWorker.controller);
await context.setOffline(true);
await page.reload();
await expectText('Chị Hồng');
await page.goto(BASE + '#/inventory');
await expectText('Omega-3 Fish Oil');
await shot('offline-kho');
await page.goto(BASE + '#/orders/1');
await expectText('Còn phải thu');
await shot('offline-chi-tiet');
await context.setOffline(false);

step('Kiểm tra safe-area / tràn ngang');
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
if (overflow) throw new Error('Trang bị tràn ngang');

await browser.close();
if (errors.length) {
  console.log('Lỗi trong console:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('✓ Tất cả bước chạy thử đều đạt');
