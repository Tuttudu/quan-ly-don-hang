// Đơn hàng: tính tiền / giá vốn / lời (hàm thuần) và các thao tác ghi DB.
import { db } from '../db/db.js';
import { todayISO, formatVnd } from './format.js';
import { allocateStock, releaseAllocations } from './inventory.js';
import { STATUS_FLOW } from './labels.js';
import { getSettings } from './settings.js';
import { estimateUnitCost } from './proxy.js';

// ---------- Tính toán thuần ----------

export function itemCost(item) {
  if (item.costTotal != null) return item.costTotal;
  return (item.unitCost || 0) * item.qty;
}

export function sumPayments(payments) {
  let deposit = 0, payment = 0, refund = 0;
  for (const p of payments) {
    if (p.kind === 'deposit') deposit += p.amount;
    else if (p.kind === 'payment') payment += p.amount;
    else if (p.kind === 'refund') refund += p.amount;
  }
  return { deposit, payment, refund, paid: deposit + payment - refund };
}

/**
 * Tổng hợp tiền của một đơn.
 *  subtotal   tiền hàng = Σ số lượng × giá bán
 *  total      khách phải trả = tiền hàng − giảm giá + phí giao (nếu khách trả)
 *  paid       đã trả = cọc + thanh toán − hoàn
 *  remaining  còn phải thu (≥ 0)
 *  overpaid   khách trả dư (≥ 0)
 *  revenue    doanh thu = tiền hàng − giảm giá
 *  cost       tổng giá vốn
 *  profit     lời = doanh thu − giá vốn − phí giao (nếu mình chịu)
 * Đơn huỷ: không còn phải thu; lời = số tiền giữ lại (đã trả − đã hoàn).
 */
export function computeOrder(order, items, payments) {
  const subtotal = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const discount = order.discount || 0;
  const shippingFee = order.shippingFee || 0;
  const shippingCharged = order.shippingPaidBy === 'customer' ? shippingFee : 0;
  const shippingCost = order.shippingPaidBy === 'me' ? shippingFee : 0;
  const pay = sumPayments(payments);
  const cost = items.reduce((s, i) => s + itemCost(i), 0);
  const costIsEstimate = items.some((i) => i.costIsEstimate);
  const revenue = subtotal - discount;

  if (order.status === 'cancelled') {
    return {
      subtotal, discount, shippingFee, shippingCharged, shippingCost,
      total: 0, ...pay, remaining: 0, overpaid: 0,
      revenue: 0, cost: 0, costIsEstimate: false,
      profit: pay.paid - (order.cancel?.writeOffCost || 0),
    };
  }
  const total = revenue + shippingCharged;
  const balance = total - pay.paid;
  return {
    subtotal, discount, shippingFee, shippingCharged, shippingCost,
    total, ...pay,
    remaining: Math.max(balance, 0),
    overpaid: Math.max(-balance, 0),
    revenue, cost, costIsEstimate,
    profit: revenue - cost - shippingCost,
  };
}

/**
 * Trạng thái tự động:
 *  - đã giao + thu đủ → Hoàn tất; Hoàn tất mà lại còn nợ → về Đã giao
 *  - đơn mua hộ: Mới + đã có tiền khách trả → Đã cọc; Đã cọc mà không còn tiền nào → về Mới
 */
export function autoStatus(order, totals) {
  if (order.type === 'proxy') {
    if (order.status === 'new' && totals.paid > 0) return 'deposited';
    if (order.status === 'deposited' && totals.paid <= 0) return 'new';
  }
  if (order.status === 'delivered' && totals.remaining === 0) return 'completed';
  if (order.status === 'completed' && totals.remaining > 0) return 'delivered';
  return order.status;
}

// ---------- Đọc dữ liệu ----------

function groupBy(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const k = r[key];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}

export function buildViews(orders, items, payments, customers) {
  const itemsBy = groupBy(items, 'orderId');
  const paysBy = groupBy(payments, 'orderId');
  const custBy = new Map(customers.map((c) => [c.id, c]));
  return orders
    .map((order) => {
      const its = itemsBy.get(order.id) || [];
      const pays = (paysBy.get(order.id) || []).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
      return { order, items: its, payments: pays, customer: custBy.get(order.customerId) || null, totals: computeOrder(order, its, pays) };
    })
    .sort((a, b) => (a.order.orderDate < b.order.orderDate ? 1 : a.order.orderDate > b.order.orderDate ? -1 : b.order.id - a.order.id));
}

export async function getOrderViews() {
  const [orders, items, payments, customers] = await Promise.all([
    db.orders.toArray(), db.orderItems.toArray(), db.payments.toArray(), db.customers.toArray(),
  ]);
  return buildViews(orders, items, payments, customers);
}

export async function getOrderView(orderId) {
  const order = await db.orders.get(orderId);
  if (!order) return null;
  const [items, payments, customer] = await Promise.all([
    db.orderItems.where('orderId').equals(orderId).toArray(),
    db.payments.where('orderId').equals(orderId).toArray(),
    db.customers.get(order.customerId),
  ]);
  return buildViews([order], items, payments, customer ? [customer] : [])[0];
}

// ---------- Ghi dữ liệu ----------

const ORDER_TABLES = () => [db.orders, db.orderItems, db.lotAllocations, db.stockLots, db.payments, db.products, db.customers, db.meta];

/** Trạng thái còn sửa được dòng hàng: hàng sẵn khi Mới; mua hộ khi Mới / Đã cọc (chưa đặt mua). */
export const ITEMS_EDITABLE = { stock: ['new'], proxy: ['new', 'deposited'] };

export function orderTypeOf(items) {
  return items.some((i) => i.source === 'proxy') ? 'proxy' : 'stock';
}

function toInt(v) {
  return Math.round(Number(v) || 0);
}

function cleanHeader(input) {
  const discount = toInt(input.discount);
  const shippingFee = toInt(input.shippingFee);
  if (discount < 0) throw new Error('Giảm giá không hợp lệ.');
  if (shippingFee < 0) throw new Error('Phí giao không hợp lệ.');
  return {
    customerId: input.customerId,
    orderDate: input.orderDate || todayISO(),
    note: String(input.note ?? '').trim(),
    discount,
    shippingFee,
    shippingPaidBy: input.shippingPaidBy === 'me' ? 'me' : 'customer',
  };
}

function cleanItems(items) {
  if (!items?.length) throw new Error('Đơn cần ít nhất một sản phẩm.');
  return items.map((i) => {
    const qty = Number(i.qty);
    if (!Number.isInteger(qty) || qty <= 0) throw new Error('Số lượng phải là số nguyên dương.');
    const unitPrice = toInt(i.unitPrice);
    if (unitPrice < 0) throw new Error('Giá bán không hợp lệ.');
    const source = i.source === 'proxy' ? 'proxy' : 'stock';
    const estUsdCents = i.estUsdCents == null ? null : Math.max(0, Math.round(Number(i.estUsdCents) || 0));
    return { productId: i.productId, qty, unitPrice, source, preferredLotId: source === 'stock' ? i.preferredLotId ?? null : null, estUsdCents };
  });
}

/** Dòng mua hộ: lưu cố định giá USD, tỷ giá, phí ship/kg, cân nặng lúc tạo → giá vốn tạm tính. */
function proxyItemRecord(orderId, it, product, settings) {
  const est = {
    usdCents: it.estUsdCents ?? product.refPriceUsdCents ?? 0,
    rate: settings.defaultExchangeRate,
    weightGrams: product.weightGrams || null,
    shipPerKg: settings.shipPerKg || 0,
  };
  const e = estimateUnitCost(est);
  return {
    orderId,
    productId: it.productId,
    productName: product.name,
    productSpec: product.spec || '',
    qty: it.qty,
    unitPrice: it.unitPrice,
    source: 'proxy',
    preferredLotId: null,
    estUsdCents: est.usdCents,
    estRate: est.rate,
    estShipPerKg: est.shipPerKg,
    estWeightGrams: est.weightGrams,
    estUnitCost: e.unitCost,
    estMissingWeight: e.missingWeight,
    actualUnitCost: null,
    unitCost: e.unitCost,
    costTotal: e.unitCost * it.qty,
    costIsEstimate: true,
    costSource: 'estimate',
    shipmentItemId: null,
  };
}

/** Thêm các dòng đơn: dòng lấy từ kho thì trừ kho FIFO, dòng mua hộ thì tính giá vốn tạm tính. Gọi trong transaction. */
async function insertItems(orderId, items) {
  const settings = await getSettings();
  for (const it of items) {
    const product = await db.products.get(it.productId);
    if (!product) throw new Error('Không tìm thấy sản phẩm.');
    if (it.source === 'proxy') {
      await db.orderItems.add(proxyItemRecord(orderId, it, product, settings));
      // Sản phẩm chưa có giá USD tham khảo mà nhập trên dòng → lưu luôn vào sản phẩm
      if (!product.refPriceUsdCents && it.estUsdCents > 0) await db.products.update(product.id, { refPriceUsdCents: it.estUsdCents });
      continue;
    }
    const itemId = await db.orderItems.add({
      orderId,
      productId: it.productId,
      productName: product.name,
      productSpec: product.spec || '',
      qty: it.qty,
      unitPrice: it.unitPrice,
      source: 'stock',
      preferredLotId: it.preferredLotId,
      unitCost: 0,
      costTotal: 0,
      costIsEstimate: false,
      costSource: 'stock',
      shipmentItemId: null,
    });
    const { costTotal } = await allocateStock(itemId, it.productId, it.qty, {
      preferredLotId: it.preferredLotId,
      productName: product.name,
    });
    await db.orderItems.update(itemId, { costTotal, unitCost: Math.round(costTotal / it.qty) });
  }
}

async function bumpProductUsage(items) {
  const now = Date.now();
  for (const it of items) {
    const p = await db.products.get(it.productId);
    if (p) await db.products.update(p.id, { saleCount: (p.saleCount || 0) + 1, lastSoldAt: now });
  }
}

/** Đồng bộ trạng thái tự động sau khi thay đổi tiền/đơn. Gọi trong transaction. */
export async function syncAutoStatus(orderId) {
  const view = await getOrderView(orderId);
  if (!view) return;
  const next = autoStatus(view.order, view.totals);
  if (next !== view.order.status) {
    await db.orders.update(orderId, {
      status: next,
      completedAt: next === 'completed' ? Date.now() : null,
      updatedAt: Date.now(),
    });
  }
}

function cleanPayment(p, orderDate) {
  const amount = toInt(p.amount);
  if (amount <= 0) throw new Error('Số tiền phải lớn hơn 0.');
  if (!['deposit', 'payment', 'refund'].includes(p.kind)) throw new Error('Loại giao dịch không hợp lệ.');
  if (!['transfer', 'cash', 'cod'].includes(p.method)) throw new Error('Hình thức không hợp lệ.');
  return { amount, kind: p.kind, method: p.method, date: p.date || orderDate || todayISO(), note: String(p.note ?? '').trim() };
}

/**
 * Tạo đơn. Dòng "Lấy từ kho" trừ kho FIFO ngay; dòng "Mua hộ" tính giá vốn tạm tính.
 * Có dòng mua hộ → đơn mua hộ (luồng Mới → Đã cọc → … → Hoàn tất).
 * input = { customerId, orderDate, note, discount, shippingFee, shippingPaidBy,
 *           items: [{ productId, qty, unitPrice, source?: 'stock'|'proxy', preferredLotId?, estUsdCents? }],
 *           payment?: { amount, kind, method, note } }
 */
export async function createOrder(input) {
  const header = cleanHeader(input);
  const items = cleanItems(input.items);
  return db.transaction('rw', ORDER_TABLES(), async () => {
    if (!(await db.customers.get(header.customerId))) throw new Error('Vui lòng chọn khách hàng.');
    const now = Date.now();
    const orderId = await db.orders.add({
      ...header,
      type: orderTypeOf(items),
      status: 'new',
      deliveredAt: null,
      completedAt: null,
      cancel: null,
      createdAt: now,
      updatedAt: now,
    });
    await insertItems(orderId, items);
    await bumpProductUsage(items);
    if (input.payment && toInt(input.payment.amount) > 0) {
      await db.payments.add({ ...cleanPayment(input.payment, header.orderDate), orderId, customerId: header.customerId, createdAt: now });
    }
    await syncAutoStatus(orderId);
    return orderId;
  });
}

export const createStockOrder = createOrder;

/**
 * Sửa đơn.
 * - Còn sửa được dòng hàng (hàng sẵn: Mới; mua hộ: Mới/Đã cọc): trả kho cũ rồi trừ kho lại,
 *   dòng mua hộ tính lại giá vốn tạm tính theo Cài đặt hiện tại. Loại đơn tự đổi theo dòng.
 * - Sau đó: chỉ sửa thông tin chung (khách, ngày, ghi chú, giảm giá, phí giao).
 */
export async function updateOrder(orderId, input) {
  const header = cleanHeader(input);
  return db.transaction('rw', ORDER_TABLES(), async () => {
    const order = await db.orders.get(orderId);
    if (!order) throw new Error('Không tìm thấy đơn.');
    if (order.status === 'cancelled') throw new Error('Đơn đã huỷ, không thể sửa.');
    if (!(await db.customers.get(header.customerId))) throw new Error('Vui lòng chọn khách hàng.');
    await db.orders.update(orderId, { ...header, updatedAt: Date.now() });
    if (header.customerId !== order.customerId) {
      await db.payments.where('orderId').equals(orderId).modify({ customerId: header.customerId });
    }
    if (input.items) {
      if (!ITEMS_EDITABLE[order.type].includes(order.status)) {
        throw new Error(order.type === 'proxy' ? 'Đơn đã đặt mua, không thể sửa sản phẩm.' : 'Đơn đã giao, không thể sửa sản phẩm.');
      }
      const items = cleanItems(input.items);
      const old = await db.orderItems.where('orderId').equals(orderId).toArray();
      await releaseAllocations(old.map((i) => i.id));
      await db.orderItems.bulkDelete(old.map((i) => i.id));
      await insertItems(orderId, items);
      const type = orderTypeOf(items);
      if (type !== order.type) {
        // Mua hộ → hàng sẵn: luồng hàng sẵn không có "Đã cọc"
        await db.orders.update(orderId, { type, status: STATUS_FLOW[type].includes(order.status) ? order.status : 'new' });
      }
    }
    await syncAutoStatus(orderId);
  });
}

export const updateStockOrder = updateOrder;

/**
 * Đổi trạng thái đơn theo luồng.
 * opts.date: ngày giao (khi chuyển sang Đã giao).
 * opts.writeOffRemaining: khi bấm Hoàn tất mà còn nợ → ghi phần còn lại vào giảm giá (xoá nợ).
 * opts.actualCosts: { [orderItemId]: giá vốn thật/cái (VND) } — cho dòng mua hộ (thường khi chuyển "Đã về").
 */
export async function setOrderStatus(orderId, status, opts = {}) {
  return db.transaction('rw', db.orders, db.orderItems, db.payments, db.customers, async () => {
    if (opts.actualCosts) {
      for (const [itemId, cost] of Object.entries(opts.actualCosts)) {
        if (cost == null || cost === '') continue; // bỏ trống → giữ tạm tính
        await applyActualCost(Number(itemId), cost, orderId);
      }
    }
    const view = await getOrderView(orderId);
    if (!view) throw new Error('Không tìm thấy đơn.');
    const { order, totals } = view;
    if (order.status === 'cancelled') throw new Error('Đơn đã huỷ.');
    const flow = STATUS_FLOW[order.type];
    if (!flow.includes(status)) throw new Error('Trạng thái không hợp lệ.');
    const patch = { status, updatedAt: Date.now() };
    const idx = flow.indexOf(status);
    const deliveredIdx = flow.indexOf('delivered');
    if (idx >= deliveredIdx) {
      patch.deliveredAt = order.deliveredAt || opts.date || todayISO();
      if (status === 'delivered' && opts.date) patch.deliveredAt = opts.date;
    } else {
      patch.deliveredAt = null;
    }
    if (status === 'completed') {
      if (totals.remaining > 0) {
        if (!opts.writeOffRemaining) throw new Error(`Đơn còn ${formatVnd(totals.remaining)} chưa thu.`);
        patch.discount = (order.discount || 0) + totals.remaining;
        patch.debtWrittenOff = (order.debtWrittenOff || 0) + totals.remaining;
      }
      patch.completedAt = Date.now();
    } else {
      patch.completedAt = null;
    }
    await db.orders.update(orderId, patch);
    await syncAutoStatus(orderId);
  });
}

/** Ghi giá vốn thật cho dòng mua hộ (null → quay về tạm tính). Gọi trong transaction. */
async function applyActualCost(itemId, cost, orderId = null) {
  const item = await db.orderItems.get(itemId);
  if (!item || (orderId != null && item.orderId !== orderId)) throw new Error('Không tìm thấy dòng đơn.');
  if (item.source !== 'proxy') throw new Error('Chỉ nhập giá vốn thật cho dòng mua hộ.');
  if (cost == null || cost === '') {
    const est = item.estUnitCost || 0;
    await db.orderItems.update(itemId, { actualUnitCost: null, unitCost: est, costTotal: est * item.qty, costIsEstimate: true, costSource: 'estimate' });
    return;
  }
  const v = toInt(cost);
  if (v < 0) throw new Error('Giá vốn không hợp lệ.');
  await db.orderItems.update(itemId, { actualUnitCost: v, unitCost: v, costTotal: v * item.qty, costIsEstimate: false, costSource: 'manual' });
}

/**
 * Sửa giá vốn thật của một dòng mua hộ. unitCost = null → bỏ, quay về giá tạm tính.
 * Giá nhập tay (costSource = 'manual') không bị ghi đè khi gắn chuyến ở giai đoạn 2.
 */
export async function setItemActualCost(itemId, unitCost) {
  return db.transaction('rw', db.orders, db.orderItems, async () => {
    const item = await db.orderItems.get(itemId);
    if (!item) throw new Error('Không tìm thấy dòng đơn.');
    const order = await db.orders.get(item.orderId);
    if (order?.status === 'cancelled') throw new Error('Đơn đã huỷ.');
    await applyActualCost(itemId, unitCost);
    await db.orders.update(item.orderId, { updatedAt: Date.now() });
  });
}

/** Giai đoạn 2: tính lại giá vốn theo chuyến chỉ được ghi đè khi giá chưa nhập tay. */
export function canOverwriteCost(item) {
  return item.source === 'proxy' && item.costSource !== 'manual';
}

/** Đánh dấu nhiều đơn mua hộ (đang Mới/Đã cọc) là "Đã đặt mua". Trả về số đơn đã chuyển. */
export async function markOrdersPurchased(orderIds) {
  let n = 0;
  for (const id of orderIds) {
    const o = await db.orders.get(id);
    if (!o || o.type !== 'proxy' || !['new', 'deposited'].includes(o.status)) continue;
    await setOrderStatus(id, 'purchased');
    n++;
  }
  return n;
}

/**
 * Huỷ đơn (hàng sẵn chưa giao / mua hộ chưa đặt mua): trả hàng lấy từ kho về đúng lô cũ, ghi khoản hoàn tiền (nếu có).
 * Phần đã trả mà không hoàn = phí giữ lại (tính là lời của đơn huỷ).
 */
export async function cancelOrder(orderId, { refundAmount = 0, method = 'transfer', reason = '', date = todayISO() } = {}) {
  return db.transaction('rw', ORDER_TABLES(), async () => {
    const view = await getOrderView(orderId);
    if (!view) throw new Error('Không tìm thấy đơn.');
    const { order, totals } = view;
    if (order.status === 'cancelled') throw new Error('Đơn đã huỷ rồi.');
    if (!canCancel(order)) {
      throw new Error(order.type === 'proxy'
        ? 'Đơn đã đặt mua, chưa huỷ được (chức năng huỷ sau khi đặt mua sẽ có ở giai đoạn sau).'
        : 'Đơn đã giao, không thể huỷ (chức năng khách trả hàng sẽ có ở giai đoạn sau).');
    }
    const refund = toInt(refundAmount);
    if (refund < 0 || refund > totals.paid) throw new Error('Số tiền hoàn không hợp lệ (tối đa bằng số khách đã trả).');
    await releaseAllocations(view.items.map((i) => i.id));
    if (refund > 0) {
      await db.payments.add({
        orderId, customerId: order.customerId, date, amount: refund, kind: 'refund', method,
        note: 'Hoàn tiền khi huỷ đơn', createdAt: Date.now(),
      });
    }
    await db.orders.update(orderId, {
      status: 'cancelled',
      cancel: { stage: order.type === 'proxy' ? 'before_purchase' : 'before_delivery', at: date, refundAmount: refund, retainedFee: totals.paid - refund, reason: String(reason).trim(), writeOffCost: 0 },
      updatedAt: Date.now(),
    });
  });
}

export const cancelStockOrder = cancelOrder;

/** Huỷ được: hàng sẵn khi Mới; mua hộ khi Mới/Đã cọc (chưa đặt mua). */
export function canCancel(order) {
  return ITEMS_EDITABLE[order.type]?.includes(order.status) ?? false;
}

// ---------- Giao dịch tiền ----------

export async function addPayment(input) {
  return db.transaction('rw', db.orders, db.orderItems, db.payments, db.customers, async () => {
    const view = await getOrderView(input.orderId);
    if (!view) throw new Error('Không tìm thấy đơn.');
    const p = cleanPayment(input);
    if (p.kind === 'refund' && p.amount > view.totals.paid) throw new Error('Số tiền hoàn lớn hơn số khách đã trả.');
    const id = await db.payments.add({ ...p, orderId: input.orderId, customerId: view.order.customerId, createdAt: Date.now() });
    await syncAutoStatus(input.orderId);
    return id;
  });
}

export async function updatePayment(paymentId, input) {
  return db.transaction('rw', db.orders, db.orderItems, db.payments, db.customers, async () => {
    const old = await db.payments.get(paymentId);
    if (!old) throw new Error('Không tìm thấy giao dịch.');
    const p = cleanPayment({ ...old, ...input });
    await db.payments.update(paymentId, p);
    const view = await getOrderView(old.orderId);
    if (view.totals.paid < 0) throw new Error('Số tiền hoàn lớn hơn số khách đã trả.');
    await syncAutoStatus(old.orderId);
  });
}

export async function deletePayment(paymentId) {
  return db.transaction('rw', db.orders, db.orderItems, db.payments, db.customers, async () => {
    const old = await db.payments.get(paymentId);
    if (!old) return;
    await db.payments.delete(paymentId);
    const view = await getOrderView(old.orderId);
    if (view.totals.paid < 0) throw new Error('Không thể xoá: số đã hoàn sẽ lớn hơn số đã trả.');
    await syncAutoStatus(old.orderId);
  });
}

/** Ghi hoàn phần khách trả dư. */
export async function refundOverpaid(orderId, { method = 'transfer', date = todayISO() } = {}) {
  const view = await getOrderView(orderId);
  if (!view || view.totals.overpaid <= 0) throw new Error('Đơn không có tiền trả dư.');
  return addPayment({ orderId, date, amount: view.totals.overpaid, kind: 'refund', method, note: 'Hoàn tiền trả dư' });
}
