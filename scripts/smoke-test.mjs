// Chạy thử toàn bộ luồng chính (SPEC-v2) trên Chromium giả lập iPhone, gồm cả chế độ offline.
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
const dialog = () => page.getByRole('dialog');
const alertBtn = (name) => page.getByRole('alertdialog').getByRole('button', { name }).click();
const expectText = async (t) => {
  await page.getByText(t, { exact: false }).first().waitFor({ timeout: 5000 });
};
async function fillMoney(locator, v) {
  await locator.fill('');
  await locator.pressSequentially(String(v));
}
const field = (label) => page.locator('.field', { hasText: label }).first();

step('Mở app');
await page.goto(BASE);
await expectText('Đơn hàng');
await shot('trang-chinh-trong');

step('Thêm 2 sản phẩm (có cân nặng, giá USD)');
for (const [name, spec, price, usd, grams] of [['Omega-3 Fish Oil', 'lọ 400 viên', 650000, '18.5', 450], ['Vitamin D3', 'lọ 300 viên', 320000, '9', 200]]) {
  await page.goto(BASE + '#/products/new');
  await page.getByLabel('Tên sản phẩm *').fill(name);
  await page.getByLabel('Quy cách').fill(spec);
  await fillMoney(field('Giá bán mặc định').locator('input'), price);
  await field('Giá mua tham khảo').locator('input').fill(usd);
  await field('Cân nặng').locator('input').fill(String(grams));
  await tapText('Lưu');
  await expectText(name);
}

step('Kho dư: nhập tay 2 Omega giá vốn 480.000');
await page.goto(BASE + '#/inventory');
await tapText('Nhập / điều chỉnh tay');
await dialog().getByRole('button', { name: /Omega-3/ }).click();
await expectText('Điều chỉnh kho dư');
await dialog().locator('.field', { hasText: 'Số lượng' }).locator('input').fill('2');
await fillMoney(dialog().locator('.field', { hasText: 'Giá vốn/cái' }).locator('input'), 480000);
await dialog().getByRole('button', { name: 'Lưu' }).click();
await expectText('Đã điều chỉnh kho');
await page.goto(BASE + '#/inventory');
await expectText('Omega-3 Fish Oil');
await shot('kho-du');

step('Thêm khách có địa chỉ chọn từ danh sách SPX');
await page.goto(BASE + '#/customers/new');
await page.getByLabel('Tên khách *').fill('Chị Hồng');
await page.getByLabel('Số điện thoại').fill('0901 234 567');
await page.getByLabel('Số nhà, đường').fill('12 Nguyễn Du');
await tapText('Chọn tỉnh/thành');
await dialog().getByRole('searchbox').fill('ho chi minh');
await dialog().getByRole('button', { name: 'Thành phố Hồ Chí Minh' }).click();
await tapText('Chọn phường/xã');
await dialog().getByRole('searchbox').fill('sai gon');
await shot('chon-phuong-xa');
await dialog().getByRole('button', { name: 'Phường Sài Gòn', exact: true }).click();
await tapText('Lưu');
await expectText('12 Nguyễn Du, Phường Sài Gòn, Thành phố Hồ Chí Minh');

step('Lên đơn 1: Omega ×3 (lấy 2 từ kho dư) + Vitamin D3, cọc tự điền');
await page.goto(BASE + '#/orders/new');
await tapText('Chọn khách hoặc thêm khách mới');
await dialog().getByRole('button', { name: /Chị Hồng/ }).click();
await expectText('Giao tới');
await tapText('Thêm sản phẩm');
await dialog().getByRole('button', { name: /Omega-3/ }).click();
await expectText('Lấy từ kho dư?');
await alertBtn('Lấy từ kho dư');
await page.locator('.card.line').first().getByLabel('Tăng').click();
await page.locator('.card.line').first().getByLabel('Tăng').click();
await expectText('Lấy 2 từ kho dư · mua thêm 1');
await tapText('Thêm sản phẩm');
await dialog().getByRole('button', { name: /Vitamin D3/ }).click();
await fillMoney(field('Phí ship SPX').locator('input'), 30000);
const deposit = await page.getByLabel('Số tiền khách đã trả').inputValue();
if (deposit !== '400.000') throw new Error('Cọc mặc định sai: ' + deposit);
await tapText('Copy tin nhắn xác nhận');
const msg = await page.evaluate(() => navigator.clipboard.readText());
if (!msg.includes('COD còn lại: 1.900.000 ₫')) throw new Error('Tin nhắn xác nhận sai:\n' + msg);
await shot('len-don');
await tapText('Tạo đơn');
await expectText('Đã tạo đơn');
await expectText('DH0001');
await shot('chi-tiet-don-moi');

step('Lên đơn 2: khách mới thêm tại chỗ, nhập địa chỉ giao ngay trong đơn');
await page.goto(BASE + '#/orders/new');
await tapText('Chọn khách hoặc thêm khách mới');
await dialog().getByRole('searchbox').fill('Anh Minh');
await dialog().getByRole('button', { name: /Thêm khách mới/ }).click();
await dialog().getByLabel('Số điện thoại').fill('+84 912 000 111');
await dialog().getByRole('button', { name: 'Lưu & chọn' }).click();
await page.getByLabel('Số nhà, đường').fill('5 Hàng Bông');
await tapText('Chọn tỉnh/thành');
await dialog().getByRole('searchbox').fill('ha noi');
await dialog().getByRole('button', { name: 'Thành phố Hà Nội' }).click();
await tapText('Chọn phường/xã');
await dialog().getByRole('searchbox').fill('hoan kiem');
await dialog().getByRole('button', { name: 'Phường Hoàn Kiếm', exact: true }).click();
await tapText('Thêm sản phẩm');
await dialog().getByRole('button', { name: /Vitamin D3/ }).click();
await page.locator('.card.line').first().getByLabel('Tăng').click();
await tapText('Khách trả đủ');
await tapText('Tạo đơn');
await expectText('DH0002');

step('Gom đơn → copy danh sách → tạo đợt mua');
await page.goto(BASE + '#/gom');
await expectText('Tổng cần mua');
await shot('gom-don');
await page.getByRole('button', { name: 'Copy', exact: true }).click();
const list = await page.evaluate(() => navigator.clipboard.readText());
if (!list.includes('- Vitamin D3 — lọ 300 viên: 3') || !list.includes('- Omega-3 Fish Oil — lọ 400 viên: 1')) throw new Error('Danh sách cần mua sai:\n' + list);
console.log('  ' + list.replace(/\n/g, '\n  '));
await page.getByRole('button', { name: 'Tạo đợt mua' }).first().click();
await alertBtn('Tạo đợt mua');
await expectText('Nhận hàng');

step('Nhận hàng: Omega về 2 (dư 1), Vitamin D3 về 3, phí ship 100.000');
await page.locator('.card', { hasText: 'Omega-3' }).getByLabel('Tăng').click();
await fillMoney(field('Tổng phí ship').locator('input'), 100000);
await expectText('Dư 1 → kho dư');
await shot('nhan-hang');
await page.getByRole('button', { name: 'Nhận hàng' }).last().click();
await alertBtn('Nhận hàng');
await expectText('Đã nhận hàng');
await expectText('Đã có hàng');
await shot('dot-mua-da-nhan');

step('Gửi SPX: xuất Excel');
await page.goto(BASE + '#/spx');
await expectText('Xuất Excel SPX (2 đơn)');
await shot('gui-spx');
const xlsxPromise = page.waitForEvent('download');
await tapText('Xuất Excel SPX');
const xlsx = await xlsxPromise;
const xlsxPath = `${SHOTS}/${xlsx.suggestedFilename()}`;
await xlsx.saveAs(xlsxPath);
console.log('  file:', xlsx.suggestedFilename());
await expectText('Chuyển 2 đơn sang "Đã gửi SPX"?');
await alertBtn('Đồng ý');
await expectText('Đã chuyển 2 đơn');

step('Đối soát COD');
await tapText('Đối soát COD');
await tapText('Chọn tất cả');
await shot('doi-soat-cod');
await page.locator('.select-bar').getByRole('button').click();
await alertBtn('Ghi COD');
await expectText('2 đơn hoàn tất');

step('Báo cáo');
await page.goto(BASE + '#/reports');
await expectText('Lời theo sản phẩm');
await shot('bao-cao');

step('Cài đặt: xuất file thử');
await page.goto(BASE + '#/settings');
const testPromise = page.waitForEvent('download');
await tapText('Xuất file thử');
const testFile = await testPromise;
await testFile.saveAs(`${SHOTS}/${testFile.suggestedFilename()}`);
console.log('  file:', testFile.suggestedFilename());
await shot('cai-dat');

step('Sao lưu (tải xuống) → xoá sạch → khôi phục');
await page.goto(BASE + '#/backup');
await expectText('Sẽ lưu');
const dlPromise = page.waitForEvent('download');
await tapText('Tải file xuống');
const dl = await dlPromise;
const backupPath = `${SHOTS}/${dl.suggestedFilename()}`;
await dl.saveAs(backupPath);
const backup = JSON.parse(readFileSync(backupPath, 'utf8'));
await page.evaluate(() => new Promise((res) => { const r = indexedDB.deleteDatabase('donhang-v2'); r.onsuccess = r.onerror = r.onblocked = res; }));
await page.reload();
await page.goto(BASE + '#/orders');
await page.locator('.empty').waitFor();
await page.goto(BASE + '#/backup');
await page.locator('input[type=file]').setInputFiles(backupPath);
await expectText('Khôi phục từ file này?');
await tapText('Ghi đè & khôi phục');
await expectText('Đã khôi phục');
const counts = await page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('donhang-v2'); r.onsuccess = () => res(r.result); });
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

step('Offline: tắt mạng, tải lại trang, vẫn xuất được Excel');
await page.goto(BASE + '#/orders');
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForFunction(() => !!navigator.serviceWorker.controller);
await context.setOffline(true);
await page.reload();
await tapText('Tất cả');
await expectText('Chị Hồng');
await page.goto(BASE + '#/settings');
const offPromise = page.waitForEvent('download');
await tapText('Xuất file thử');
await offPromise;
await shot('offline');
await context.setOffline(false);

step('Kiểm tra tràn ngang');
for (const path of ['#/orders', '#/gom', '#/spx', '#/inventory', '#/more', '#/settings']) {
  await page.goto(BASE + path);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (overflow) throw new Error('Trang bị tràn ngang: ' + path);
}

await browser.close();
if (errors.length) {
  console.log('Lỗi trong console:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('✓ Chạy thử xong, không có lỗi. Ảnh ở', SHOTS, '· file Excel:', xlsxPath);
