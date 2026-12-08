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
