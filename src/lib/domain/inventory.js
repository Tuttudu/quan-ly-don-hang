// Kho theo lô, xuất kho FIFO (lô vào kho trước bán trước).
import { db } from '../db/db.js';
import { todayISO, daysBetween } from './format.js';

export class InsufficientStockError extends Error {
  constructor(productName, requested, available) {
    super(`Không đủ hàng "${productName}": cần ${requested}, trong kho chỉ còn ${available}.`);
    this.name = 'InsufficientStockError';
    this.requested = requested;
    this.available = available;
  }
}

export function sortFifo(lots) {
  return [...lots].sort((a, b) =>
    a.receivedDate === b.receivedDate ? a.id - b.id : a.receivedDate < b.receivedDate ? -1 : 1,
  );
}

export function sellableLots(lots) {
  return lots.filter((l) => l.status === 'available' && l.qtyRemaining > 0);
}

/**
 * Lập kế hoạch lấy hàng (thuần, không ghi DB).
 * @returns [{ lotId, qty, unitCost }]
 * Ném InsufficientStockError nếu không đủ.
 */
export function planFifo(lots, qty, { preferredLotId = null, productName = '' } = {}) {
  let usable = sortFifo(sellableLots(lots));
  if (preferredLotId != null) {
    const i = usable.findIndex((l) => l.id === preferredLotId);
    if (i > 0) usable = [usable[i], ...usable.slice(0, i), ...usable.slice(i + 1)];
  }
  const available = usable.reduce((s, l) => s + l.qtyRemaining, 0);
  if (!Number.isInteger(qty) || qty <= 0) throw new Error('Số lượng phải là số nguyên dương.');
  if (qty > available) throw new InsufficientStockError(productName, qty, available);
  const plan = [];
  let need = qty;
  for (const lot of usable) {
    if (need === 0) break;
    const take = Math.min(need, lot.qtyRemaining);
    plan.push({ lotId: lot.id, qty: take, unitCost: lot.unitCost });
    need -= take;
  }
  return plan;
}

export function planCost(plan) {
  return plan.reduce((s, a) => s + a.qty * a.unitCost, 0);
}

// ---------- Thao tác DB ----------

export async function getAvailableQty(productId) {
  const lots = await db.stockLots.where('productId').equals(productId).toArray();
  return sellableLots(lots).reduce((s, l) => s + l.qtyRemaining, 0);
}

/** Trừ kho cho một dòng đơn. Gọi bên trong transaction. Trả về { allocations, costTotal }. */
export async function allocateStock(orderItemId, productId, qty, { preferredLotId = null, productName = '' } = {}) {
  const lots = await db.stockLots.where('productId').equals(productId).toArray();
  const plan = planFifo(lots, qty, { preferredLotId, productName });
  for (const a of plan) {
    const lot = lots.find((l) => l.id === a.lotId);
    await db.stockLots.update(a.lotId, { qtyRemaining: lot.qtyRemaining - a.qty });
    await db.lotAllocations.add({ orderItemId, lotId: a.lotId, qty: a.qty, unitCost: a.unitCost });
  }
  return { allocations: plan, costTotal: planCost(plan) };
}

/** Trả hàng của các dòng đơn về đúng lô cũ và xoá phân bổ. Gọi bên trong transaction. */
export async function releaseAllocations(orderItemIds) {
  if (!orderItemIds.length) return;
  const allocs = await db.lotAllocations.where('orderItemId').anyOf(orderItemIds).toArray();
  for (const a of allocs) {
    const lot = await db.stockLots.get(a.lotId);
    if (lot) await db.stockLots.update(a.lotId, { qtyRemaining: lot.qtyRemaining + a.qty });
  }
  await db.lotAllocations.bulkDelete(allocs.map((a) => a.id));
}

function validateLotInput({ qty, unitCost }) {
  if (!Number.isInteger(qty) || qty <= 0) throw new Error('Số lượng phải là số nguyên dương.');
  if (!Number.isInteger(unitCost) || unitCost < 0) throw new Error('Giá vốn không hợp lệ.');
}

export async function addManualLot({ productId, qty, unitCost, receivedDate, expiryDate = null, note = '' }) {
  validateLotInput({ qty, unitCost });
  if (!(await db.products.get(productId))) throw new Error('Không tìm thấy sản phẩm.');
  const now = Date.now();
  return db.stockLots.add({
    productId,
    qtyIn: qty,
    qtyRemaining: qty,
    unitCost,
    sourceType: 'manual',
    sourceShipmentId: null,
    sourceShipmentItemId: null,
    sourceOrderId: null,
    receivedDate: receivedDate || todayISO(),
    expiryDate: expiryDate || null,
    status: 'available',
    note,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Sửa lô: giá vốn, ngày vào kho, hạn dùng, ghi chú.
 * Nếu đổi giá vốn thì cập nhật lại giá vốn của các dòng đơn đã lấy từ lô này.
 * (Số lượng thay đổi qua adjustLot để có lịch sử.)
 */
export async function updateLot(lotId, patch) {
  return db.transaction('rw', db.stockLots, db.lotAllocations, db.orderItems, async () => {
    const lot = await db.stockLots.get(lotId);
    if (!lot) throw new Error('Không tìm thấy lô.');
    const allowed = {};
    for (const k of ['unitCost', 'receivedDate', 'expiryDate', 'note']) if (k in patch) allowed[k] = patch[k];
    if ('unitCost' in allowed && (!Number.isInteger(allowed.unitCost) || allowed.unitCost < 0))
      throw new Error('Giá vốn không hợp lệ.');
    await db.stockLots.update(lotId, { ...allowed, updatedAt: Date.now() });
    if ('unitCost' in allowed && allowed.unitCost !== lot.unitCost) {
      const allocs = await db.lotAllocations.where('lotId').equals(lotId).toArray();
      for (const a of allocs) await db.lotAllocations.update(a.id, { unitCost: allowed.unitCost });
      await recomputeItemCosts([...new Set(allocs.map((a) => a.orderItemId))]);
    }
  });
}

export async function recomputeItemCosts(orderItemIds) {
  for (const id of orderItemIds) {
    const allocs = await db.lotAllocations.where('orderItemId').equals(id).toArray();
    const item = await db.orderItems.get(id);
    if (!item) continue;
    const costTotal = allocs.reduce((s, a) => s + a.qty * a.unitCost, 0);
    await db.orderItems.update(id, { costTotal, unitCost: item.qty ? Math.round(costTotal / item.qty) : 0 });
  }
}

/** Điều chỉnh số lượng lô (hàng hỏng, kiểm kê lệch...). qtyDelta âm = giảm. */
export async function adjustLot(lotId, { qtyDelta, reason = '', date = todayISO() }) {
  return db.transaction('rw', db.stockLots, db.stockAdjustments, async () => {
    const lot = await db.stockLots.get(lotId);
    if (!lot) throw new Error('Không tìm thấy lô.');
    if (!Number.isInteger(qtyDelta) || qtyDelta === 0) throw new Error('Số lượng điều chỉnh không hợp lệ.');
    const next = lot.qtyRemaining + qtyDelta;
    if (next < 0) throw new Error(`Lô chỉ còn ${lot.qtyRemaining}, không thể giảm ${-qtyDelta}.`);
    await db.stockLots.update(lotId, { qtyRemaining: next, updatedAt: Date.now() });
    return db.stockAdjustments.add({
      productId: lot.productId,
      lotId,
      qty: qtyDelta,
      date,
      reason,
      costVnd: -qtyDelta * lot.unitCost, // dương = lỗ
      createdAt: Date.now(),
    });
  });
}

/** Xoá lô — chỉ khi chưa bán gì từ lô này. */
export async function deleteLot(lotId) {
  return db.transaction('rw', db.stockLots, db.lotAllocations, db.stockAdjustments, async () => {
    const used = await db.lotAllocations.where('lotId').equals(lotId).count();
    if (used) throw new Error('Lô này đã có đơn lấy hàng, không thể xoá. Hãy dùng "Điều chỉnh" để giảm số lượng.');
    await db.stockAdjustments.where('lotId').equals(lotId).delete();
    await db.stockLots.delete(lotId);
  });
}

/**
 * Tóm tắt kho theo sản phẩm.
 * @returns [{ product, totalQty, totalValue, avgCost, lots:[lot + {ageDays, stale, expiring, expired}], hasStale, hasExpiring }]
 */
export async function getInventory({ staleDays = 30, expiryWarnDays = 90, today = todayISO(), includeEmpty = false } = {}) {
  const [lots, products] = await Promise.all([db.stockLots.toArray(), db.products.toArray()]);
  const byProduct = new Map();
  for (const lot of lots) {
    if (!includeEmpty && lot.qtyRemaining <= 0) continue;
    const ageDays = daysBetween(lot.receivedDate, today);
    const daysToExpiry = lot.expiryDate ? daysBetween(today, lot.expiryDate) : null;
    const l = {
      ...lot,
      ageDays,
      daysToExpiry,
      stale: lot.qtyRemaining > 0 && ageDays > staleDays,
      expired: daysToExpiry != null && daysToExpiry < 0,
      expiring: daysToExpiry != null && daysToExpiry < expiryWarnDays,
    };
    if (!byProduct.has(lot.productId)) byProduct.set(lot.productId, []);
    byProduct.get(lot.productId).push(l);
  }
  const rows = [];
  for (const [productId, pl] of byProduct) {
    const product = products.find((p) => p.id === productId) || { id: productId, name: '(sản phẩm đã xoá)' };
    const sorted = sortFifo(pl);
    const avail = sorted.filter((l) => l.status === 'available');
    const totalQty = avail.reduce((s, l) => s + l.qtyRemaining, 0);
    const incomingQty = sorted.filter((l) => l.status === 'incoming').reduce((s, l) => s + l.qtyRemaining, 0);
    const totalValue = sorted.reduce((s, l) => s + l.qtyRemaining * l.unitCost, 0);
    const allQty = totalQty + incomingQty;
    rows.push({
      product,
      totalQty,
      incomingQty,
      totalValue,
      avgCost: allQty ? Math.round(totalValue / allQty) : 0,
      lots: sorted,
      hasStale: sorted.some((l) => l.stale),
      hasExpiring: sorted.some((l) => l.expiring && l.qtyRemaining > 0),
    });
  }
  rows.sort((a, b) => a.product.name.localeCompare(b.product.name, 'vi'));
  return rows;
}
