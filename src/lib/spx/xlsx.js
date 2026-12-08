// Đọc / ghi file .xlsx ở mức XML, không dựng lại workbook.
// Mục đích: điền dữ liệu vào CHÍNH file mẫu của SPX mà giữ nguyên mọi thứ khác
// (định dạng, ô chọn, ghi chú, hình ảnh, công thức, sheet ẩn).
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';

const decodeXml = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

export const escapeXml = (s) =>
  String(s)
    // bỏ ký tự điều khiển không hợp lệ trong XML
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** "A" → 1, "AC" → 29 */
export function colToNum(col) {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

/** 1 → "A", 29 → "AC" */
export function numToCol(n) {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function openXlsx(bytes) {
  return unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
}

/** Đường dẫn file XML của sheet theo tên, và vị trí (0-based) của sheet trong workbook. */
export function sheetInfo(files, sheetName) {
  const wb = strFromU8(files['xl/workbook.xml']);
  const rels = strFromU8(files['xl/_rels/workbook.xml.rels']);
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => {
    const tag = m[0];
    return { name: decodeXml(tag.match(/\bname="([^"]*)"/)[1]), rid: tag.match(/\br:id="([^"]*)"/)[1] };
  });
  const index = sheets.findIndex((s) => s.name === sheetName);
  if (index < 0) throw new Error(`File mẫu không có sheet "${sheetName}".`);
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`Id="${sheets[index].rid}"`));
  let target = rel.match(/Target="([^"]*)"/)[1];
  target = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
  return { path: target, index, names: sheets.map((s) => s.name) };
}

export function readSharedStrings(files) {
  const f = files['xl/sharedStrings.xml'];
  if (!f) return [];
  const xml = strFromU8(f);
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => decodeXml(t[1])).join(''),
  );
}

/** Đọc toàn bộ ô có giá trị của một sheet → mảng các dòng, mỗi dòng là { "A": giá trị, ... } kèm số dòng. */
export function readSheet(files, sheetName) {
  const { path } = sheetInfo(files, sheetName);
  const xml = strFromU8(files[path]);
  const shared = readSharedStrings(files);
  const rows = [];
  for (const rm of xml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells = {};
    for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const ref = attrs.match(/\br="([A-Z]+)\d+"/)[1];
      const t = (attrs.match(/\bt="([^"]*)"/) || [])[1];
      const body = cm[2] || '';
      let v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      if (t === 'inlineStr') v = [...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((x) => decodeXml(x[1])).join('');
      else if (v === undefined || v === '') continue;
      else if (t === 's') v = shared[Number(v)];
      else if (t === 'str' || t === 'e') v = decodeXml(v);
      else if (t === 'b') v = v === '1';
      else v = Number(v);
      cells[ref] = v;
    }
    if (Object.keys(cells).length) rows.push({ r: Number(rm[1]), cells });
  }
  return rows;
}

/**
 * Điền dữ liệu vào một sheet của file mẫu, giữ nguyên mọi thứ khác.
 * rows: mảng dòng bắt đầu từ startRow; mỗi dòng là { "A": giá trị, ... }.
 *   - string → ô chữ (shared string). number → ô số. null/undefined/'' → bỏ qua.
 * styles: { "C": "F" } — ô cột C dùng định dạng của ô cột F cùng dòng (ví dụ để ép ô chữ "@"); hoặc số style cụ thể.
 * Đồng thời: đặt sheet này làm sheet mở mặc định, yêu cầu Excel tính lại công thức khi mở.
 */
export function fillSheet(templateBytes, sheetName, rows, { startRow = 2, styles = {} } = {}) {
  const files = openXlsx(templateBytes);
  const { path, index } = sheetInfo(files, sheetName);
  let xml = strFromU8(files[path]);

  // --- shared strings ---
  let sstXml = strFromU8(files['xl/sharedStrings.xml']);
  let unique = (sstXml.match(/<si>/g) || []).length;
  const sstIndex = new Map();
  const newSi = [];
  let added = 0;
  const strIdx = (s) => {
    added++;
    if (sstIndex.has(s)) return sstIndex.get(s);
    const i = unique + newSi.length;
    newSi.push(`<si><t xml:space="preserve">${escapeXml(s)}</t></si>`);
    sstIndex.set(s, i);
    return i;
  };

  const cellXml = (ref, value, s) => {
    const sAttr = s != null ? ` s="${s}"` : '';
    if (typeof value === 'number') return `<c r="${ref}"${sAttr}><v>${value}</v></c>`;
    return `<c r="${ref}"${sAttr} t="s"><v>${strIdx(String(value))}</v></c>`;
  };

  // Tách phần sheetData để thay từng dòng
  const sdStart = xml.indexOf('<sheetData>');
  const sdEnd = xml.indexOf('</sheetData>');
  if (sdStart < 0 || sdEnd < 0) throw new Error('Không đọc được sheet trong file mẫu.');
  let data = xml.slice(sdStart + '<sheetData>'.length, sdEnd);

  rows.forEach((row, i) => {
    const r = startRow + i;
    const entries = Object.entries(row).filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (!entries.length) return;
    const rowRe = new RegExp(`<row\\b[^>]*\\br="${r}"[^>]*?(?:/>|>([\\s\\S]*?)</row>)`);
    const m = data.match(rowRe);
    let cells = [];
    let rowOpen = `<row r="${r}">`;
    if (m) {
      rowOpen = m[0].match(/^<row\b[^>]*?(?=\/?>)/)[0] + '>';
      cells = [...(m[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g)].map((c) => ({
        col: c[1].match(/\br="([A-Z]+)\d+"/)[1],
        xml: c[0],
        s: (c[1].match(/\bs="(\d+)"/) || [])[1],
      }));
    }
    for (const [col, value] of entries) {
      const existing = cells.find((c) => c.col === col);
      const ref = styles[col];
      const style = typeof ref === 'string' ? (cells.find((c) => c.col === ref)?.s ?? existing?.s) : (ref ?? existing?.s);
      const x = cellXml(`${col}${r}`, value, style);
      if (existing) existing.xml = x;
      else cells.push({ col, xml: x });
    }
    cells.sort((a, b) => colToNum(a.col) - colToNum(b.col));
    const newRow = `${rowOpen}${cells.map((c) => c.xml).join('')}</row>`;
    if (m) {
      data = data.replace(m[0], () => newRow);
    } else {
      // chèn đúng thứ tự dòng
      const after = [...data.matchAll(/<row\b[^>]*\br="(\d+)"/g)].find((x) => Number(x[1]) > r);
      data = after ? data.slice(0, after.index) + newRow + data.slice(after.index) : data + newRow;
    }
  });
  xml = xml.slice(0, sdStart) + '<sheetData>' + data + xml.slice(sdEnd);

  // Sheet mở mặc định
  for (const name of Object.keys(files)) {
    if (!/^xl\/worksheets\/[^/]+\.xml$/.test(name) || name === path) continue;
    const t = strFromU8(files[name]);
    if (t.includes('tabSelected="1"')) files[name] = strToU8(t.replace(/ tabSelected="1"/g, ''));
  }
  xml = xml.replace(/<sheetView\b([^>]*?)(\/?)>/, (all, attrs, slash) => `<sheetView${attrs.replace(/ tabSelected="[^"]*"/, '')} tabSelected="1"${slash}>`);
  files[path] = strToU8(xml);

  let wb = strFromU8(files['xl/workbook.xml']);
  wb = wb.replace(/<workbookView\b([^>]*?)(\/?)>/, (all, attrs, slash) => `<workbookView${attrs.replace(/ (activeTab|firstSheet)="[^"]*"/g, '')} activeTab="${index}"${slash}>`);
  // Excel tính lại các cột công thức kiểm tra của SPX khi mở file
  if (/<calcPr\b/.test(wb)) wb = wb.replace(/<calcPr\b([^>]*?)(\/?)>/, (all, attrs, slash) => `<calcPr${attrs.replace(/ fullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${slash}>`);
  files['xl/workbook.xml'] = strToU8(wb);

  if (newSi.length || added) {
    sstXml = sstXml.replace('</sst>', newSi.join('') + '</sst>');
    sstXml = sstXml.replace(/<sst\b[^>]*>/, (tag) => {
      const count = Number((tag.match(/\bcount="(\d+)"/) || [])[1] || 0) + added;
      return tag.replace(/\bcount="\d+"/, `count="${count}"`).replace(/\buniqueCount="\d+"/, `uniqueCount="${unique + newSi.length}"`);
    });
    files['xl/sharedStrings.xml'] = strToU8(sstXml);
  }

  return zipSync(files, { level: 6 });
}
