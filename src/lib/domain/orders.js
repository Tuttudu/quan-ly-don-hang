// Đơn hàng: lên đơn, tính tiền, trạng thái, tiền cọc/COD, huỷ đơn, hàng hoàn.
import { db } from '../db/db.js';
import { todayISO } from './format.js';
import { getSettings } from './settings.js';
import { STATUS_FLOW, ORDER_STATUS } from './labels.js';
import { normalizePhone } from './address.js';

const ORDER_TABLES = () => [db.orders, db.orderItems, db.products, db.stockMoves, db.payments, db.customers];

/** Mã đơn dùng khi nói chuyện với khách và khi xuất SPX: DH0012 */
export function orderCode(id) {
  return 'DH' + String(id).padStart(4, '0');
}

// ---------- Tính toán thuần (không đụng CSDL) ----------

/** Số còn phải mua cho dòng: số lượng − lấy từ kho dư − đã nhận từ đợt mua. */
export function lineNeed(i) {
  return Math.max((i.qty || 0) - (i.fromStockQty || 0) - (i.receivedQty || 0), 0);
}

/** Giá vốn của dòng: { cost, known }. known = false khi còn phần chưa có giá vốn. */
export function lineCost(i) {
  const fs = i.fromStockQty || 0;
  const rq = i.receivedQty || 0;
  let known = fs + rq >= i.qty;
  let cost = 0;
  if (fs > 0) {
    if (i.stockCostTotal == null) known = false;
    else cost += i.stockCostTotal;
  }
  if (rq > 0) {
    if (i.buyCostTotal == null) known = false;
    else cost += i.buyCostTotal;
  }
  return { cost, known };
}

/** Tiền cọc mặc định = mức cọc × tổng số sản phẩm. */
export function defaultDeposit(items, depositPerItem) {
  return items.reduce((s, i) => s + (Number(i.qty) || 0), 0) * (depositPerItem || 0);
}

export function sumPayments(payments) {
  let paid = 0;
  let deposited = 0;
  for (const p of payments) {
    if (p.kind === 'refund') paid -= p.amount;
    else paid += p.amount;
    if (p.kind === 'deposit') deposited += p.amount;
  }
  return { paid, deposited };
}

/**
 * Tổng tiền, đã trả, COD cần thu, giá vốn, lời của một đơn.
 * estimateUnitCost(item) → giá vốn/cái tạm tính cho dòng chưa có giá vốn (hoặc null).
 */
export function computeOrder(order, items, payments = [], { estimateUnitCost = null } = {}) {
  const subtotal = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const discount = order.discount || 0;
  const shippingFee = order.shippingFee || 0;
  const shippingCharged = order.shippingPaidBy === 'me' ? 0 : shippingFee;
  const total = Math.max(subtotal - discount + shippingCharged, 0);
  const { paid, deposited } = sumPayments(payments);
  const cancelled = order.status === 'cancelled';
  const cod = cancelled ? 0 : Math.max(total - paid, 0);
  const overpaid = cancelled ? 0 : Math.max(paid - total, 0);

  let cost = 0;
  let costKnown = true;
  let costIsEstimate = false;
  for (const i of items) {
    const c = lineCost(i);
    if (c.known) {
      cost += c.cost;
      continue;
    }
    const est = estimateUnitCost ? estimateUnitCost(i) : null;
    if (est != null && est > 0) {
      cost += est * i.qty;
      costIsEstimate = true;
    } else costKnown = false;
  }

  let profit;
  if (cancelled) {
    // Đơn huỷ: hàng đã về kho; lời/lỗ = tiền giữ lại − chi phí ship (nếu là hàng hoàn)
    const returned = order.cancelReason === 'returned';
    profit = paid - (returned ? shippingFee + (order.returnShipFee || 0) : 0);
    costKnown = true;
    costIsEstimate = false;
    cost = 0;
  } else {
    profit = subtotal - discount - cost - (order.shippingPaidBy === 'me' ? shippingFee : 0);
  }

  const qty = items.reduce((s, i) => s + i.qty, 0);
  return { subtotal, discount, shippingFee, shippingCharged, total, paid, deposited, cod, overpaid, cost, costKnown, costIsEstimate, profit, qty };
}

/** Tin nhắn xác nhận gửi khách. */
export function confirmMessage(view) {
  const { order, items, totals, customer } = view;
  const lines = [`Xác nhận đơn ${orderCode(order.id)}${customer ? ` – ${customer.name}` : ''}`];
  for (const i of items) {
    const name = [i.productName, i.productSpec].filter(Boolean).join(' (') + (i.productSpec ? ')' : '');
    lines.push(`- ${name} × ${i.qty}: ${money(i.qty * i.unitPrice)}`);
  }
  if (totals.discount) lines.push(`Giảm giá: −${money(totals.discount)}`);
  if (totals.shippingCharged) lines.push(`Phí ship: ${money(totals.shippingCharged)}`);
  lines.push(`Tổng: ${money(totals.total)}`);
  if (totals.paid > 0) lines.push(`${totals.paid >= totals.total ? 'Đã thanh toán' : 'Đã cọc'}: ${money(totals.paid)}`);
  lines.push(totals.cod > 0 ? `COD còn lại: ${money(totals.cod)}` : 'Không thu COD');
  return lines.join('\n');
}

function money(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₫';
}

// ---------- Đọc dữ liệu ----------

/** Tỷ giá gần nhất: của đợt mua mới nhất đã nhận, hoặc tỷ giá mặc định trong Cài đặt. */
export async function latestRate() {
  const batches = await db.batches.toArray();
  const withRate = batches.filter((b) => b.rate > 0).sort((a, b) => (a.receivedDate || a.sentDate || '').localeCompare(b.receivedDate || b.sentDate || '') || a.id - b.id);
  if (withRate.length) return withRate[withRate.length - 1].rate;
  return (await getSettings()).defaultExchangeRate;
}

export function makeEstimator(products, rate) {
  return (i) => {
    const p = products.get(i.productId);
    if (!p) return null;
    if (p.refPriceUsdCents > 0) return Math.round((p.refPriceUsdCents * rate) / 100);
    return p.lastCost ?? null;
  };
}

async function viewContext() {
  const [products, rate] = await Promise.all([db.products.toArray(), latestRate()]);
  const map = new Map(products.map((p) => [p.id, p]));
  return { products: map, estimateUnitCost: makeEstimator(map, rate) };
}

function buildView(order, items, payments, customer, ctx) {
  const sortedPayments = payments.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  return {
    order,
    customer,
    items,
    payments: sortedPayments,
    totals: computeOrder(order, items, sortedPayments, { estimateUnitCost: ctx.estimateUnitCost }),
  };
}

export async function getOrderView(orderId) {
  const order = await db.orders.get(orderId);
  if (!order) return null;
  const [items, payments, customer, ctx] = await Promise.all([
    db.orderItems.where('orderId').equals(orderId).sortBy('id'),
    db.payments.where('orderId').equals(orderId).toArray(),
    db.customers.get(order.customerId),
    viewContext(),
  ]);
  return buildView(order, items, payments, customer, ctx);
}

/** Mọi đơn (mới nhất trước), kèm dòng hàng, giao dịch, khách và số liệu tính sẵn. */
export async function getOrderViews(filterFn = null) {
  const [orders, items, payments, customers, ctx] = await Promise.all([
    db.orders.toArray(),
    db.orderItems.toArray(),
    db.payments.toArray(),
    db.customers.toArray(),
    viewContext(),
  ]);
  const group = (rows) => {
    const m = new Map();
    for (const r of rows) {
      if (!m.has(r.orderId)) m.set(r.orderId, []);
      m.get(r.orderId).push(r);
    }
    return m;
  };
  const itemsBy = group(items.sort((a, b) => a.id - b.id));
  const payBy = group(payments);
  const custBy = new Map(customers.map((c) => [c.id, c]));
  return orders
    .filter((o) => !filterFn || filterFn(o))
    .sort((a, b) => (a.orderDate < b.orderDate ? 1 : a.orderDate > b.orderDate ? -1 : b.id - a.id))
    .map((o) => buildView(o, itemsBy.get(o.id) || [], payBy.get(o.id) || [], custBy.get(o.customerId), ctx));
}

// ---------- Kho dư (dùng chung trong giao dịch) ----------

export async function addStockMove(move) {
  return db.stockMoves.add({ date: todayISO(), note: '', orderId: null, batchId: null, unitCost: null, ...move, createdAt: Date.now() });
}

/** Lấy hàng từ kho dư cho đơn. Trả về tổng giá vốn (null nếu sản phẩm chưa có giá vốn). */
async function takeFromStock(product, qty, orderId, date) {
  if (qty <= 0) return 0;
  const p = await db.products.get(product);
  if (!p) throw new Error('Không tìm thấy sản phẩm.');
  if ((p.stockQty || 0) < qty) throw new Error(`Kho dư chỉ còn ${p.stockQty || 0} "${p.name}".`);
  await db.products.update(p.id, { stockQty: p.stockQty - qty });
  await addStockMove({ productId: p.id, date, qty: -qty, kind: 'order', orderId, unitCost: p.lastCost ?? null });
  return p.lastCost == null ? null : p.lastCost * qty;
}

/** Đưa hàng về kho dư. unitCost: cập nhật giá vốn gần nhất nếu có. */
export async function putToStock(productId, qty, { kind, date = todayISO(), unitCost = null, orderId = null, batchId = null, note = '' }) {
  if (qty <= 0) return;
  const p = await db.products.get(productId);
  if (!p) return;
  const patch = { stockQty: (p.stockQty || 0) + qty, lastStockInAt: date };
  if (unitCost != null) patch.lastCost = Math.round(unitCost);
  await db.products.update(productId, patch);
  await addStockMove({ productId, date, qty, kind, orderId, batchId, unitCost: unitCost != null ? Math.round(unitCost) : p.lastCost ?? null, note });
}

// ---------- Ghi dữ liệu ----------

function cleanItems(items) {
  if (!items?.length) throw new Error('Đơn cần ít nhất một sản phẩm.');
  return items.map((i) => {
    const qty = Math.floor(Number(i.qty));
    if (!(qty >= 1)) throw new Error('Số lượng phải từ 1 trở lên.');
    const fromStockQty = Math.min(Math.max(Math.floor(Number(i.fromStockQty) || 0), 0), qty);
    return { productId: Number(i.productId), qty, unitPrice: Math.max(0, Math.round(Number(i.unitPrice) || 0)), fromStockQty };
  });
}

function cleanShip(ship, customer) {
  const s = ship || {};
  const pick = (k) => String(s[k] ?? customer?.[k] ?? '').trim();
  return { name: pick('name'), phone: normalizePhone(pick('phone')), street: pick('street'), ward: pick('ward'), province: pick('province') };
}

function cleanHeader(input) {
  return {
    orderDate: input.orderDate || todayISO(),
    discount: Math.max(0, Math.round(Number(input.discount) || 0)),
    shippingFee: Math.max(0, Math.round(Number(input.shippingFee) || 0)),
    shippingPaidBy: input.shippingPaidBy === 'me' ? 'me' : 'customer',
    note: String(input.note ?? '').trim(),
    shipNote: String(input.shipNote ?? '').trim(), // "Lưu ý giao hàng" trên file SPX
  };
}

async function writeItems(orderId, items, date) {
  let allReady = true;
  for (const it of items) {
    const p = await db.products.get(it.productId);
    if (!p) throw new Error('Có sản phẩm không còn tồn tại.');
    const stockCostTotal = await takeFromStock(it.productId, it.fromStockQty, orderId, date);
    await db.orderItems.add({
      orderId,
      productId: it.productId,
      productName: p.name,
      productSpec: p.spec || '',
      qty: it.qty,
      unitPrice: it.unitPrice,
      fromStockQty: it.fromStockQty,
      stockCostTotal: it.fromStockQty > 0 ? stockCostTotal : 0,
      receivedQty: 0,
      buyCostTotal: null,
    });
    await db.products.update(p.id, { saleCount: (p.saleCount || 0) + 1, lastSoldAt: Date.now() });
    if (it.fromStockQty < it.qty) allReady = false;
  }
  return allReady;
}

/**
 * Lên đơn.
 * input: { customerId, orderDate, items: [{ productId, qty, unitPrice, fromStockQty }], discount, shippingFee,
 *          shippingPaidBy, note, shipNote, ship?: {name, phone, street, ward, province}, payment?: { amount, kind, date } }
 * Dòng lấy từ kho dư bị trừ kho ngay; nếu mọi dòng đều đủ hàng từ kho dư → đơn vào thẳng "Đã có hàng".
 */
export async function createOrder(input) {
  const items = cleanItems(input.items);
  const header = cleanHeader(input);
  return db.transaction('rw', ORDER_TABLES(), async () => {
    const customer = await db.customers.get(Number(input.customerId));
    if (!customer) throw new Error('Vui lòng chọn khách hàng.');
    const now = Date.now();
    const ship = cleanShip(input.ship, customer);
    // Khách chưa có địa chỉ → lưu luôn địa chỉ giao của đơn này cho khách
    if (!customer.province && ship.province) {
      await db.customers.update(customer.id, { street: ship.street, ward: ship.ward, province: ship.province, ...(customer.phone ? {} : { phone: ship.phone }), updatedAt: now });
    }
    const orderId = await db.orders.add({
      customerId: customer.id,
      ...header,
      ship,
      status: 'new',
      batchId: null,
      deferred: false,
      trackingCode: '',
      cancelReason: null,
      returnShipFee: 0,
      createdAt: now,
      updatedAt: now,
    });
    const allReady = await writeItems(orderId, items, header.orderDate);
    if (allReady) await db.orders.update(orderId, { status: 'ready', readyAt: now });
    const pay = input.payment;
    if (pay && Number(pay.amount) > 0) {
      await db.payments.add({ orderId, date: pay.date || header.orderDate, amount: Math.round(Number(pay.amount)), kind: pay.kind || 'deposit', note: pay.note || '', createdAt: now });
    }
    return orderId;
  });
}

/** Đơn còn sửa được sản phẩm: Mới / Đã có hàng (lấy từ kho dư), chưa nhận hàng từ đợt mua nào. */
export function itemsEditable(order, items) {
  return ['new', 'ready'].includes(order.status) && !order.batchId && items.every((i) => !(i.receivedQty > 0));
}

/** Sửa đơn. Gửi input.items để thay dòng hàng (chỉ khi itemsEditable). */
export async function updateOrder(orderId, input) {
  return db.transaction('rw', ORDER_TABLES(), async () => {
    const order = await db.orders.get(orderId);
    if (!order) throw new Error('Không tìm thấy đơn.');
    if (order.status === 'cancelled') throw new Error('Đơn đã huỷ, không thể sửa.');
    const patch = { ...cleanHeader({ ...order, ...input }), updatedAt: Date.now() };
    if (input.customerId && Number(input.customerId) !== order.customerId) {
      const c = await db.customers.get(Number(input.customerId));
      if (!c) throw new Error('Không tìm thấy khách.');
      patch.customerId = c.id;
    }
    if (input.ship) patch.ship = cleanShip(input.ship, null);
    if (input.items) {
      const old = await db.orderItems.where('orderId').equals(orderId).toArray();
      if (!itemsEditable(order, old)) throw new Error('Đơn đã đặt mua/nhận hàng, không sửa được sản phẩm.');
      const items = cleanItems(input.items);
      // trả hàng đã lấy từ kho dư về kho, rồi lấy lại theo dòng mới
      for (const i of old) {
        if (i.fromStockQty > 0) {
          const p = await db.products.get(i.productId);
          if (p) {
            await db.products.update(p.id, { stockQty: (p.stockQty || 0) + i.fromStockQty });
            await addStockMove({ productId: p.id, qty: i.fromStockQty, kind: 'release', orderId, unitCost: i.stockCostTotal != null ? Math.round(i.stockCostTotal / i.fromStockQty) : null });
          }
        }
      }
      await db.orderItems.where('orderId').equals(orderId).delete();
      const allReady = await writeItems(orderId, items, patch.orderDate);
      patch.status = allReady ? 'ready' : 'new';
    }
    await db.orders.update(orderId, patch);
  });
}

/** Trạng thái có thể chuyển tới từ trạng thái hiện tại (tiến hoặc lùi một bước). */
export function statusMoves(status) {
  const i = STATUS_FLOW.indexOf(status);
  if (i < 0) return { next: null, prev: null };
  return { next: STATUS_FLOW[i + 1] || null, prev: STATUS_FLOW[i - 1] || null };
}

/**
 * Đổi trạng thái nhiều đơn cùng lúc (tiến hoặc lùi đúng một bước).
 * Trả về { changed, skipped: [{ id, reason }] }.
 */
export async function setOrdersStatus(orderIds, target, { date = todayISO() } = {}) {
  if (!STATUS_FLOW.includes(target)) throw new Error('Trạng thái không hợp lệ.');
  return db.transaction('rw', db.orders, db.orderItems, async () => {
    let changed = 0;
    const skipped = [];
    for (const id of orderIds) {
      const o = await db.orders.get(id);
      if (!o) continue;
      if (o.status === target) continue;
      const { next, prev } = statusMoves(o.status);
      if (target !== next && target !== prev) {
        skipped.push({ id, reason: `đang "${ORDER_STATUS[o.status]}"` });
        continue;
      }
      const patch = { status: target, updatedAt: Date.now() };
      if (target === next) {
        if (target === 'ready') {
          // Đánh dấu tay là đã có hàng: phần còn thiếu coi như đã nhận (chưa có giá vốn)
          const items = await db.orderItems.where('orderId').equals(id).toArray();
          for (const i of items) {
            const need = lineNeed(i);
            if (need > 0) await db.orderItems.update(i.id, { receivedQty: (i.receivedQty || 0) + need, buyCostTotal: null });
          }
          patch.readyAt = Date.now();
        }
        if (target === 'sent') patch.sentDate = date;
        if (target === 'completed') patch.completedDate = date;
        if (target === 'purchased') patch.deferred = false;
      } else {
        if (o.status === 'purchased') patch.batchId = null;
        if (o.status === 'completed') patch.completedDate = null;
      }
      await db.orders.update(id, patch);
      changed++;
    }
    return { changed, skipped };
  });
}

export async function setTrackingCode(orderId, code) {
  await db.orders.update(orderId, { trackingCode: String(code ?? '').trim(), updatedAt: Date.now() });
}

// ---------- Tiền ----------

function cleanPayment(p) {
  const amount = Math.round(Number(p.amount) || 0);
  if (amount <= 0) throw new Error('Số tiền phải lớn hơn 0.');
  const kind = ['deposit', 'payment', 'cod', 'refund'].includes(p.kind) ? p.kind : 'payment';
  return { amount, kind, date: p.date || todayISO(), note: String(p.note ?? '').trim() };
}

async function autoComplete(orderId) {
  const v = await getOrderView(orderId);
  if (v && v.order.status === 'sent' && v.totals.cod === 0 && v.payments.some((p) => p.kind === 'cod')) {
    await db.orders.update(orderId, { status: 'completed', completedDate: todayISO(), updatedAt: Date.now() });
  }
}

/** Ghi tiền. Ghi COD cho đơn "Đã gửi SPX" mà đủ tiền → tự "Hoàn tất". */
export async function addPayment({ orderId, ...p }) {
  const data = cleanPayment(p);
  return db.transaction('rw', db.orders, db.orderItems, db.payments, db.customers, db.products, db.batches, db.meta, async () => {
    const o = await db.orders.get(orderId);
    if (!o) throw new Error('Không tìm thấy đơn.');
    const id = await db.payments.add({ orderId, ...data, createdAt: Date.now() });
    if (data.kind === 'cod') await autoComplete(orderId);
    return id;
  });
}

export async function updatePayment(paymentId, p) {
  await db.payments.update(paymentId, cleanPayment(p));
}

export async function deletePayment(paymentId) {
  await db.payments.delete(paymentId);
}

/** Đối soát COD: ghi giao dịch COD đúng số còn lại cho từng đơn "Đã gửi SPX" rồi chuyển "Hoàn tất". */
export async function recordCod(orderIds, { date = todayISO() } = {}) {
  let n = 0;
  for (const id of orderIds) {
    await db.transaction('rw', db.orders, db.orderItems, db.payments, db.customers, db.products, db.batches, db.meta, async () => {
      const v = await getOrderView(id);
      if (!v || v.order.status !== 'sent') return;
      if (v.totals.cod > 0) await db.payments.add({ orderId: id, date, amount: v.totals.cod, kind: 'cod', note: 'Đối soát COD', createdAt: Date.now() });
      await db.orders.update(id, { status: 'completed', completedDate: date, updatedAt: Date.now() });
      n++;
    });
  }
  return n;
}

// ---------- Huỷ đơn / hàng hoàn ----------

/**
 * Huỷ đơn hoặc ghi nhận hàng hoàn.
 * opts: { returned: bool (hàng hoàn sau khi gửi SPX), refundAmount, returnShipFee, date, note }
 * Hàng đang có của đơn (lấy từ kho dư + đã nhận từ đợt mua) được cộng vào kho dư, với giá vốn của đơn nếu đã có.
 * Phần chưa nhận của đơn đã đặt mua sẽ thành hàng dư khi đợt mua về.
 */
export async function cancelOrder(orderId, opts = {}) {
  const date = opts.date || todayISO();
  return db.transaction('rw', ORDER_TABLES(), async () => {
    const o = await db.orders.get(orderId);
    if (!o) throw new Error('Không tìm thấy đơn.');
    if (o.status === 'cancelled') throw new Error('Đơn đã huỷ rồi.');
    if (o.status === 'completed') throw new Error('Đơn đã hoàn tất, không huỷ được.');
    const returned = !!opts.returned;
    if (returned && o.status !== 'sent') throw new Error('Chỉ ghi hàng hoàn cho đơn đã gửi SPX.');
    const items = await db.orderItems.where('orderId').equals(orderId).toArray();
    for (const i of items) {
      const back = returned ? i.qty : (i.fromStockQty || 0) + (i.receivedQty || 0);
      if (back <= 0) continue;
      // giá vốn/cái của phần hàng đơn đang giữ (null nếu có phần chưa rõ giá vốn)
      const fs = i.fromStockQty || 0;
      const rq = i.receivedQty || 0;
      let ok = fs + rq > 0;
      let sum = 0;
      if (fs > 0) i.stockCostTotal == null ? (ok = false) : (sum += i.stockCostTotal);
      if (rq > 0) i.buyCostTotal == null ? (ok = false) : (sum += i.buyCostTotal);
      const unitCost = ok ? sum / (fs + rq) : null;
      await putToStock(i.productId, back, { kind: returned ? 'return' : 'cancel', date, unitCost, orderId });
      await db.orderItems.update(i.id, { returnedToStock: back });
    }
    const payments = await db.payments.where('orderId').equals(orderId).toArray();
    const { paid } = sumPayments(payments);
    const refund = Math.round(Number(opts.refundAmount) || 0);
    if (refund < 0) throw new Error('Số tiền hoàn không hợp lệ.');
    if (refund > paid) throw new Error('Số tiền hoàn lớn hơn số khách đã trả.');
    if (refund > 0) await db.payments.add({ orderId, date, amount: refund, kind: 'refund', note: returned ? 'Hoàn tiền (hàng hoàn)' : 'Hoàn tiền khi huỷ đơn', createdAt: Date.now() });
    await db.orders.update(orderId, {
      status: 'cancelled',
      statusBeforeCancel: o.status,
      cancelReason: returned ? 'returned' : 'cancel',
      cancelNote: String(opts.note ?? '').trim(),
      returnShipFee: returned ? Math.max(0, Math.round(Number(opts.returnShipFee) || 0)) : 0,
      cancelledDate: date,
      updatedAt: Date.now(),
    });
  });
}
