// Mua hộ: giá vốn tạm tính, gợi ý tách dòng, danh sách cần mua (hàm thuần).
import { formatDate, formatUsd, todayISO } from './format.js';
import { PROXY_TO_BUY_STATUSES } from './labels.js';

/**
 * Giá vốn tạm tính cho 1 đơn vị hàng mua hộ.
 *   = giá mua USD × tỷ giá + cân nặng (kg) × phí ship ước tính/kg
 * Thiếu cân nặng → chỉ tính phần tiền hàng (missingWeight = true).
 */
export function estimateUnitCost({ usdCents = 0, rate = 0, weightGrams = null, shipPerKg = 0 }) {
  const goods = ((Number(usdCents) || 0) / 100) * (Number(rate) || 0);
  const w = Number(weightGrams) || 0;
  const ship = w > 0 ? (w / 1000) * (Number(shipPerKg) || 0) : 0;
  return {
    unitCost: Math.round(goods + ship),
    goods: Math.round(goods),
    ship: Math.round(ship),
    missingUsd: !(Number(usdCents) > 0),
    missingWeight: !(w > 0),
  };
}

/**
 * Chia số lượng khách cần thành phần lấy từ kho và phần mua hộ.
 * Đủ hàng → toàn bộ từ kho; hết → toàn bộ mua hộ; thiếu → tách.
 */
export function splitByStock(qty, available) {
  const fromStock = Math.max(0, Math.min(qty, available));
  return { fromStock, toBuy: qty - fromStock, kind: fromStock === qty ? 'enough' : fromStock === 0 ? 'none' : 'partial' };
}

/** Đơn mua hộ còn chờ đặt mua (Mới / Đã cọc). */
export function isAwaitingPurchase(order) {
  return order.type === 'proxy' && PROXY_TO_BUY_STATUSES.includes(order.status);
}

/**
 * Gộp các dòng mua hộ của nhiều đơn theo sản phẩm.
 * views: [{ order, items }] — chỉ lấy dòng source = 'proxy'.
 * Trả về { rows: [{ productId, name, spec, brand, qty, usdCents, missingPrice }], totalQty, totalUsdCents, missingPrice }
 * usdCents của một dòng gộp = Σ (số lượng × giá USD đã lưu trên dòng đơn).
 */
export function aggregateToBuy(views, products = []) {
  const prodBy = new Map(products.map((p) => [p.id, p]));
  const byProduct = new Map();
  for (const v of views) {
    for (const it of v.items) {
      if (it.source !== 'proxy') continue;
      let r = byProduct.get(it.productId);
      if (!r) {
        const p = prodBy.get(it.productId);
        r = { productId: it.productId, name: it.productName, spec: it.productSpec || '', brand: p?.brand || '', qty: 0, usdCents: 0, missingPrice: false };
        byProduct.set(it.productId, r);
      }
      r.qty += it.qty;
      if (it.estUsdCents > 0) r.usdCents += it.estUsdCents * it.qty;
      else r.missingPrice = true;
    }
  }
  const rows = [...byProduct.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return {
    rows,
    totalQty: rows.reduce((s, r) => s + r.qty, 0),
    totalUsdCents: rows.reduce((s, r) => s + r.usdCents, 0),
    missingPrice: rows.some((r) => r.missingPrice),
  };
}

/** Văn bản "Cần mua" để gửi bạn bên Mỹ. */
export function formatToBuyText(agg, date = todayISO()) {
  const lines = [`Cần mua (${formatDate(date)}):`];
  for (const r of agg.rows) {
    const name = [r.brand && !r.name.toLowerCase().includes(r.brand.toLowerCase()) ? r.brand : '', r.name].filter(Boolean).join(' ');
    const label = r.spec ? `${name} — ${r.spec}` : name;
    let price;
    if (r.missingPrice && r.usdCents === 0) price = 'chưa có giá';
    else if (r.missingPrice) price = `~${formatUsd(r.usdCents)} (có phần chưa có giá)`;
    else price = `~${formatUsd(r.usdCents)}`;
    lines.push(`- ${label}: ${r.qty} (${price})`);
  }
  lines.push(`Tổng: ${agg.totalQty} món`);
  lines.push(`Tiền ước tính: ~${formatUsd(agg.totalUsdCents)}${agg.missingPrice ? ' (chưa gồm sản phẩm chưa có giá)' : ''}`);
  return lines.join('\n');
}
