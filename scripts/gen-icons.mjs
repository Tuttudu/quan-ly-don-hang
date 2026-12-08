// Sinh icon PNG từ scripts/icon.svg bằng Playwright (Chromium có sẵn).
// Chạy: npm run icons
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(join(root, 'scripts/icon.svg'), 'utf8');
const out = join(root, 'public/icons');
mkdirSync(out, { recursive: true });

// scale < 1: thu nhỏ hình vào giữa (vùng an toàn cho icon maskable của Android)
const targets = [
  { file: 'icon-192.png', size: 192, scale: 1 },
  { file: 'icon-512.png', size: 512, scale: 1 },
  { file: 'icon-maskable-512.png', size: 512, scale: 0.8 },
  { file: 'apple-touch-icon.png', size: 180, scale: 1 },
];

// Dùng require để lấy Playwright cài toàn cục (không thêm vào dependency của dự án).
// Nếu máy bạn chưa có: npx playwright install chromium && npm i -g playwright
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  const inner = t.size * t.scale;
  const off = (t.size - inner) / 2;
  await page.setContent(
    `<html><body style="margin:0;background:#1f4d3a">
      <div style="position:absolute;left:${off}px;top:${off}px;width:${inner}px;height:${inner}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
    </body></html>`,
  );
  writeFileSync(join(out, t.file), await page.screenshot({ omitBackground: false }));
  console.log('✓', t.file);
}
await browser.close();
// favicon dùng thẳng SVG
writeFileSync(join(out, 'favicon.svg'), svg);
console.log('✓ favicon.svg');
