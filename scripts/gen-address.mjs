// Sinh danh sách tỉnh/thành và phường/xã (địa chỉ 2 cấp) từ file mẫu import của SPX,
// để tên trong app luôn khớp từng chữ với SPX.
// Chạy lại khi SPX cập nhật file mẫu:  npm run gen:address
import { readFileSync, writeFileSync } from 'node:fs';
import { openXlsx, readSheet } from '../src/lib/spx/xlsx.js';

const TEMPLATE = new URL('../templates/spx-import-template.xlsx', import.meta.url);
const OUT = new URL('../src/lib/data/vn-address.json', import.meta.url);

const files = openXlsx(readFileSync(TEMPLATE));
const clean = (s) => String(s ?? '').trim();

const provinces = readSheet(files, 'State_list(2)')
  .filter((r) => r.r > 1)
  .map((r) => clean(r.cells.A))
  .filter(Boolean);

const wards = new Map(provinces.map((p) => [p, []]));
for (const r of readSheet(files, 'City_list(2)')) {
  if (r.r === 1) continue;
  const p = clean(r.cells.A);
  const w = clean(r.cells.B);
  if (!p || !w) continue;
  if (!wards.has(p)) throw new Error(`Phường/xã "${w}" thuộc tỉnh "${p}" không có trong State_list(2)`);
  if (!wards.get(p).includes(w)) wards.get(p).push(w);
}

const out = provinces.map((p) => [p, wards.get(p)]);
writeFileSync(OUT, JSON.stringify(out) + '\n');
console.log(`Đã ghi ${provinces.length} tỉnh/thành, ${out.reduce((s, [, w]) => s + w.length, 0)} phường/xã → src/lib/data/vn-address.json`);
