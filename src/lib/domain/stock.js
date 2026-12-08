// Kho dư: chỉ còn một con số tồn cho mỗi sản phẩm (không theo lô).
import { db } from '../db/db.js';
import { todayISO, daysBetween } from './format.js';
import { addStockMove } from './orders.js';

/**
 * Điều chỉnh tay (hàng hỏng, kiểm kê, nhập thêm).
 * delta > 0: cộng vào kho (unitCost: giá vốn/cái nếu biết → cập nhật giá vốn gần nhất).
 */
export async function adjustStock(productId, { delta, reason = '', unitCost = null, date = todayISO() }) {
  const d = Math.trunc(Number(delta) || 0);
  if (!d) throw new Error('Nhập số lượng thay đổi.');
  return db.transaction('rw', db.products, db.stockMoves, async () => {
    const p = await db.products.get(productId);
    if (!p) throw new Error('Không tìm thấy sản phẩm.');
    const next = (p.stockQty || 0) + d;
    if (next < 0) throw new Error(`Kho chỉ còn ${p.stockQty || 0}, không trừ được ${-d}.`);
    const patch = { stockQty: next };
    const cost = unitCost != null && unitCost !== '' && Number(unitCost) > 0 ? Math.round(Number(unitCost)) : null;
    if (d > 0) {
      patch.lastStockInAt = date;
      if (cost != null) patch.lastCost = cost;
    }
    await db.products.update(productId, patch);
    await addStockMove({ productId, date, qty: d, kind: 'adjust', note: String(reason).trim(), unitCost: cost ?? p.lastCost ?? null });
  });
}

/** Danh sách kho dư: sản phẩm có tồn > 0 kèm số ngày tồn (từ lần nhập gần nhất). */
export function stockRows(products, today = todayISO()) {
  return products
    .filter((p) => (p.stockQty || 0) > 0)
    .map((p) => ({
      product: p,
      qty: p.stockQty,
      unitCost: p.lastCost,
      value: p.lastCost != null ? p.lastCost * p.stockQty : null,
      days: p.lastStockInAt ? daysBetween(p.lastStockInAt, today) : null,
    }))
    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || a.product.name.localeCompare(b.product.name, 'vi'));
}

export async function stockMovesOf(productId) {
  const moves = await db.stockMoves.where('productId').equals(productId).toArray();
  return moves.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
}
