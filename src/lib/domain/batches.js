// Gom đơn đi mua, đợt mua, nhận hàng (giá vốn + phân hàng cho đơn).
import { db } from '../db/db.js';
import { todayISO, addDays, formatDate } from './format.js';
import { getSettings } from './settings.js';
import { lineNeed, putToStock, getOrderViews } from './orders.js';

// ---------- Gom đơn ----------

/** Khoảng ngày mặc định: từ sau đợt gom trước đến hôm nay. */
export async function defaultGomRange(today = todayISO()) {
  const batches = await db.batches.toArray();
  const last = batches.filter((b) => b.rangeTo).sort((a, b) => a.rangeTo.localeCompare(b.rangeTo) || a.id - b.id).pop();
  if (last) return { from: addDays(last.rangeTo, 1) <= today ? addDays(last.rangeTo, 1) : today, to: today };
  const news = await db.orders.where('status').equals('new').toArray();
  const oldest = news.map((o) => o.orderDate).sort()[0];
  return { from: oldest && oldest < today ? oldest : today, to: today };
}

/** Đơn "Mới" trong khoảng ngày, cộng các đơn đã để lại từ đợt trước (deferred). Chỉ đơn còn cần mua. */
export function pickGomOrders(views, { from, to }) {
  return views
    .filter((v) => v.order.status === 'new')
    .filter((v) => v.order.deferred || (v.order.orderDate >= from && v.order.orderDate <= to))
    .filter((v) => v.items.some((i) => lineNeed(i) > 0))
    .sort((a, b) => (a.order.orderDate < b.order.orderDate ? -1 : a.order.orderDate > b.order.orderDate ? 1 : a.order.id - b.order.id));
}

/** Bảng gộp theo sản phẩm: tổng đặt − đã lấy kho dư (− đã nhận trước đó) = cần mua. */
export function aggregateNeeds(views, products) {
  const pmap = products instanceof Map ? products : new Map(products.map((p) => [p.id, p]));
  const rows = new Map();
  for (const v of views) {
    for (const i of v.items) {
      if (!rows.has(i.productId)) {
        const p = pmap.get(i.productId);
        rows.set(i.productId, {
          productId: i.productId,
          name: p?.name ?? i.productName,
          spec: p?.spec ?? i.productSpec ?? '',
          usdCents: p?.refPriceUsdCents || 0,
          ordered: 0,
          fromStock: 0,
          received: 0,
          need: 0,
        });
      }
      const r = rows.get(i.productId);
      r.ordered += i.qty;
      r.fromStock += i.fromStockQty || 0;
      r.received += i.receivedQty || 0;
      r.need += lineNeed(i);
    }
  }
  const list = [...rows.values()].sort((a, b) => b.need - a.need || a.name.localeCompare(b.name, 'vi'));
  const toBuy = list.filter((r) => r.need > 0);
  return {
    rows: list,
    toBuy,
    totalQty: toBuy.reduce((s, r) => s + r.need, 0),
    totalUsdCents: toBuy.reduce((s, r) => s + r.need * r.usdCents, 0),
    missingPrice: toBuy.some((r) => !r.usdCents),
  };
}

/** Tin nhắn gửi bạn bên Mỹ. */
export function formatBuyText(agg, date = todayISO()) {
  const lines = [`Cần mua (${formatDate(date)}):`];
  for (const r of agg.toBuy) lines.push(`- ${r.name}${r.spec ? ` — ${r.spec}` : ''}: ${r.need}`);
  let total = `Tổng: ${agg.totalQty} món`;
  if (agg.totalUsdCents > 0) total += ` · Ước tính ~$${Math.round(agg.totalUsdCents / 100)}`;
  if (agg.missingPrice && agg.totalUsdCents > 0) total += ' (chưa gồm món chưa có giá)';
  lines.push(total);
  return lines.join('\n');
}

/**
 * Tạo đợt mua từ các đơn đã chọn: đơn → "Đã đặt mua", gắn vào đợt.
 * skippedIds: đơn trong khoảng nhưng bỏ tích → để đợt sau (vẫn được gom lần tới).
 */
export async function createBatch({ orderIds, skippedIds = [], from, to, date = todayISO(), note = '' }) {
  if (!orderIds?.length) throw new Error('Chưa chọn đơn nào.');
  const settings = await getSettings();
  return db.transaction('rw', db.orders, db.orderItems, db.products, db.batches, db.batchItems, db.payments, db.customers, db.meta, async () => {
    const views = await getOrderViews((o) => orderIds.includes(o.id));
    const valid = views.filter((v) => v.order.status === 'new');
    if (!valid.length) throw new Error('Các đơn đã chọn không còn ở trạng thái Mới.');
    const products = await db.products.toArray();
    const agg = aggregateNeeds(valid, products);
    const batchId = await db.batches.add({
      sentDate: date,
      rangeFrom: from || null,
      rangeTo: to || date,
      status: 'ordered',
      rate: settings.defaultExchangeRate,
      shipFeeVnd: 0,
      shipSplit: 'qty',
      receivedDate: null,
      note: String(note || '').trim(),
      createdAt: Date.now(),
    });
    for (const r of agg.toBuy) {
      await db.batchItems.add({
        batchId,
        productId: r.productId,
        productName: r.name,
        productSpec: r.spec,
        qtyNeeded: r.need,
        qtyReceived: null,
        usdCents: r.usdCents,
        unitCost: null,
        unitCostManual: null,
        allocations: [],
        surplusQty: 0,
      });
    }
    for (const v of valid) {
      const need = v.items.reduce((s, i) => s + lineNeed(i), 0);
      await db.orders.update(v.order.id, need > 0 ? { status: 'purchased', batchId, deferred: false, updatedAt: Date.now() } : { status: 'ready', deferred: false, updatedAt: Date.now() });
    }
    for (const id of skippedIds) {
      const o = await db.orders.get(id);
      if (o && o.status === 'new') await db.orders.update(id, { deferred: true });
    }
    return batchId;
  });
}

// ---------- Nhận hàng ----------

/**
 * Giá vốn/cái cho từng dòng của đợt = giá USD × tỷ giá + phí ship Mỹ→VN chia theo số lượng (hoặc cân nặng).
 * items: [{ qtyReceived, usdCents, weightGrams, unitCostManual }]
 * Trả về { units: [giá vốn/cái], split: 'qty'|'weight' (thực dùng), weightFallback: bool }.
 */
export function computeBatchCosts({ items, rate, shipFeeVnd = 0, shipSplit = 'qty' }) {
  const got = items.filter((i) => (i.qtyReceived || 0) > 0);
  let split = shipSplit;
  let weightFallback = false;
  if (split === 'weight' && got.some((i) => !(i.weightGrams > 0))) {
    split = 'qty';
    weightFallback = true;
  }
  const totalQty = got.reduce((s, i) => s + i.qtyReceived, 0);
  const totalW = got.reduce((s, i) => s + i.qtyReceived * (i.weightGrams || 0), 0);
  const units = items.map((i) => {
    if (i.unitCostManual != null && i.unitCostManual !== '') return Math.round(Number(i.unitCostManual));
    const base = ((i.usdCents || 0) * (rate || 0)) / 100;
    let ship = 0;
    if (shipFeeVnd > 0 && (i.qtyReceived || 0) > 0) {
      ship = split === 'weight' ? (shipFeeVnd * i.weightGrams) / totalW : shipFeeVnd / totalQty;
    }
    return Math.round(base + ship);
  });
  return { units, split, weightFallback };
}

/**
 * Phân hàng nhận được cho các đơn: đơn đặt trước được trước.
 * orders: [{ order, items }] (đã lọc đơn trong đợt, chưa huỷ); received: Map productId → số nhận.
 * Trả về { alloc: [{ orderItemId, orderId, productId, qty }], surplus: Map productId → số dư, complete: Set orderId }.
 */
export function allocateBatch(orders, received) {
  const left = new Map(received);
  const alloc = [];
  const sorted = [...orders].sort((a, b) => (a.order.orderDate < b.order.orderDate ? -1 : a.order.orderDate > b.order.orderDate ? 1 : a.order.id - b.order.id));
  const complete = new Set();
  for (const { order, items } of sorted) {
    let full = true;
    for (const i of items) {
      const need = lineNeed(i);
      if (need <= 0) continue;
      const avail = left.get(i.productId) || 0;
      const take = Math.min(need, avail);
      if (take > 0) {
        alloc.push({ orderItemId: i.id, orderId: order.id, productId: i.productId, qty: take });
        left.set(i.productId, avail - take);
      }
      if (take < need) full = false;
    }
    if (full) complete.add(order.id);
  }
  for (const [k, v] of left) if (v <= 0) left.delete(k);
  return { alloc, surplus: left, complete };
}

/**
 * Nhận hàng cho đợt mua.
 * input: { receivedDate, rate, shipFeeVnd, shipSplit, items: [{ id?, productId, qtyReceived, usdCents, unitCostManual }] }
 *   (dòng không có id = sản phẩm bạn bên Mỹ gửi thêm, ngoài danh sách)
 * Kết quả: đơn đủ hàng → "Đã có hàng" (giá vốn được điền); đơn thiếu giữ "Đã đặt mua"; hàng dư → kho dư.
 */
export async function receiveBatch(batchId, input) {
  const date = input.receivedDate || todayISO();
  const rate = Math.round(Number(input.rate) || 0);
  if (rate <= 0) throw new Error('Vui lòng nhập tỷ giá.');
  const shipFeeVnd = Math.max(0, Math.round(Number(input.shipFeeVnd) || 0));
  const shipSplit = input.shipSplit === 'weight' ? 'weight' : 'qty';
  return db.transaction('rw', db.batches, db.batchItems, db.orders, db.orderItems, db.products, db.stockMoves, async () => {
    const batch = await db.batches.get(batchId);
    if (!batch) throw new Error('Không tìm thấy đợt mua.');
    if (batch.status === 'received') throw new Error('Đợt này đã nhận hàng rồi.');
    const products = new Map((await db.products.toArray()).map((p) => [p.id, p]));

    // Ghi dòng của đợt (thêm dòng ngoài danh sách nếu có)
    const rows = [];
    for (const it of input.items) {
      const qtyReceived = Math.max(0, Math.floor(Number(it.qtyReceived) || 0));
      const p = products.get(Number(it.productId));
      if (!p) throw new Error('Có sản phẩm không còn tồn tại.');
      let row;
      if (it.id) row = await db.batchItems.get(it.id);
      else {
        if (!qtyReceived) continue;
        const id = await db.batchItems.add({ batchId, productId: p.id, productName: p.name, productSpec: p.spec || '', qtyNeeded: 0, allocations: [], surplusQty: 0 });
        row = await db.batchItems.get(id);
      }
      rows.push({ row, qtyReceived, usdCents: Math.max(0, Math.round(Number(it.usdCents) || 0)), unitCostManual: it.unitCostManual === '' || it.unitCostManual == null ? null : Math.round(Number(it.unitCostManual)), weightGrams: p.weightGrams || 0 });
    }
    const { units } = computeBatchCosts({ items: rows, rate, shipFeeVnd, shipSplit });

    // Phân hàng cho đơn trong đợt (chưa huỷ), đơn đặt trước được trước
    const orders = (await db.orders.where('batchId').equals(batchId).toArray()).filter((o) => o.status === 'purchased');
    const withItems = [];
    for (const o of orders) withItems.push({ order: o, items: await db.orderItems.where('orderId').equals(o.id).toArray() });
    const received = new Map();
    rows.forEach((r) => received.set(r.row.productId, (received.get(r.row.productId) || 0) + r.qtyReceived));
    const { alloc, surplus, complete } = allocateBatch(withItems, received);

    const unitOf = new Map();
    rows.forEach((r, k) => unitOf.set(r.row.productId, units[k]));
    for (const a of alloc) {
      const i = await db.orderItems.get(a.orderItemId);
      const add = unitOf.get(a.productId) * a.qty;
      const prevKnown = !(i.receivedQty > 0) || i.buyCostTotal != null;
      await db.orderItems.update(i.id, { receivedQty: (i.receivedQty || 0) + a.qty, buyCostTotal: prevKnown ? (i.buyCostTotal || 0) + add : null });
    }
    for (const id of complete) await db.orders.update(id, { status: 'ready', readyAt: Date.now(), updatedAt: Date.now() });

    // Hàng dư → kho dư, cập nhật giá vốn gần nhất
    for (const [productId, qty] of surplus) {
      await putToStock(productId, qty, { kind: 'batch', date, unitCost: unitOf.get(productId), batchId });
    }

    // Lưu lại dòng của đợt (kèm phân bổ để sửa giá vốn về sau)
    for (let k = 0; k < rows.length; k++) {
      const r = rows[k];
      await db.batchItems.update(r.row.id, {
        qtyReceived: r.qtyReceived,
        usdCents: r.usdCents,
        unitCostManual: r.unitCostManual,
        unitCost: units[k],
        allocations: alloc.filter((a) => a.productId === r.row.productId).map((a) => ({ orderItemId: a.orderItemId, orderId: a.orderId, qty: a.qty })),
        surplusQty: surplus.get(r.row.productId) || 0,
      });
    }
    // Dòng trong danh sách nhưng không có trong input → coi như nhận 0
    for (const bi of await db.batchItems.where('batchId').equals(batchId).toArray()) {
      if (bi.qtyReceived == null) await db.batchItems.update(bi.id, { qtyReceived: 0, unitCost: null, allocations: [], surplusQty: 0 });
    }
    await db.batches.update(batchId, { status: 'received', receivedDate: date, rate, shipFeeVnd, shipSplit });
    return { completeOrders: complete.size, shortOrders: orders.length - complete.size, surplus: [...surplus.entries()] };
  });
}

/**
 * Sửa giá vốn của đợt đã nhận (tỷ giá, phí ship, giá USD, giá vốn tay). Không đổi số lượng.
 * Giá vốn của các dòng đơn đã được phân hàng và giá vốn gần nhất của sản phẩm được cập nhật theo.
 */
export async function updateBatchCosts(batchId, input) {
  const rate = Math.round(Number(input.rate) || 0);
  if (rate <= 0) throw new Error('Vui lòng nhập tỷ giá.');
  const shipFeeVnd = Math.max(0, Math.round(Number(input.shipFeeVnd) || 0));
  const shipSplit = input.shipSplit === 'weight' ? 'weight' : 'qty';
  return db.transaction('rw', db.batches, db.batchItems, db.orderItems, db.products, db.stockMoves, async () => {
    const batch = await db.batches.get(batchId);
    if (!batch || batch.status !== 'received') throw new Error('Đợt chưa nhận hàng.');
    const bis = await db.batchItems.where('batchId').equals(batchId).toArray();
    const products = new Map((await db.products.toArray()).map((p) => [p.id, p]));
    const byId = new Map((input.items || []).map((x) => [x.id, x]));
    const rows = bis.map((bi) => {
      const x = byId.get(bi.id) || {};
      return {
        bi,
        qtyReceived: bi.qtyReceived || 0,
        usdCents: x.usdCents != null ? Math.max(0, Math.round(Number(x.usdCents) || 0)) : bi.usdCents,
        unitCostManual: 'unitCostManual' in x ? (x.unitCostManual === '' || x.unitCostManual == null ? null : Math.round(Number(x.unitCostManual))) : bi.unitCostManual,
        weightGrams: products.get(bi.productId)?.weightGrams || 0,
      };
    });
    const { units } = computeBatchCosts({ items: rows, rate, shipFeeVnd, shipSplit });
    for (let k = 0; k < rows.length; k++) {
      const { bi } = rows[k];
      const oldUnit = bi.unitCost || 0;
      const delta = units[k] - oldUnit;
      if (delta && bi.qtyReceived) {
        for (const a of bi.allocations || []) {
          const i = await db.orderItems.get(a.orderItemId);
          if (i && i.buyCostTotal != null) await db.orderItems.update(i.id, { buyCostTotal: i.buyCostTotal + delta * a.qty });
        }
        if (bi.surplusQty > 0) {
          const moves = await db.stockMoves.where('batchId').equals(batchId).filter((m) => m.productId === bi.productId).toArray();
          for (const m of moves) await db.stockMoves.update(m.id, { unitCost: units[k] });
          // chỉ đổi giá vốn gần nhất nếu lần nhập kho mới nhất của sản phẩm là từ đợt này
          const last = (await db.stockMoves.where('productId').equals(bi.productId).filter((m) => m.qty > 0).sortBy('id')).pop();
          if (last && last.batchId === batchId) await db.products.update(bi.productId, { lastCost: units[k] });
        }
      }
      await db.batchItems.update(bi.id, { usdCents: rows[k].usdCents, unitCostManual: rows[k].unitCostManual, unitCost: bi.qtyReceived ? units[k] : null });
    }
    await db.batches.update(batchId, { rate, shipFeeVnd, shipSplit });
  });
}

/** Đơn nhận thiếu: chuyển sang đợt sau (về "Mới", giữ phần hàng đã nhận). */
export async function deferOrder(orderId) {
  const o = await db.orders.get(orderId);
  if (!o || o.status !== 'purchased') throw new Error('Chỉ chuyển được đơn đang "Đã đặt mua".');
  await db.orders.update(orderId, { status: 'new', batchId: null, deferred: true, updatedAt: Date.now() });
}

export async function deleteBatch(batchId) {
  return db.transaction('rw', db.batches, db.batchItems, db.orders, async () => {
    const b = await db.batches.get(batchId);
    if (!b) return;
    if (b.status === 'received') throw new Error('Đợt đã nhận hàng, không xoá được.');
    const orders = await db.orders.where('batchId').equals(batchId).toArray();
    for (const o of orders) if (o.status === 'purchased') await db.orders.update(o.id, { status: 'new', batchId: null, deferred: true });
    await db.batchItems.where('batchId').equals(batchId).delete();
    await db.batches.delete(batchId);
  });
}

export async function getBatchView(batchId) {
  const batch = await db.batches.get(batchId);
  if (!batch) return null;
  const [items, views] = await Promise.all([
    db.batchItems.where('batchId').equals(batchId).sortBy('id'),
    getOrderViews((o) => o.batchId === batchId),
  ]);
  return { batch, items, orders: views, short: views.filter((v) => v.order.status === 'purchased' && batch.status === 'received') };
}

export async function listBatches() {
  const [batches, items, orders] = await Promise.all([db.batches.toArray(), db.batchItems.toArray(), db.orders.toArray()]);
  return batches
    .sort((a, b) => b.sentDate.localeCompare(a.sentDate) || b.id - a.id)
    .map((b) => {
      const its = items.filter((i) => i.batchId === b.id);
      const os = orders.filter((o) => o.batchId === b.id);
      return {
        batch: b,
        qtyNeeded: its.reduce((s, i) => s + (i.qtyNeeded || 0), 0),
        qtyReceived: its.reduce((s, i) => s + (i.qtyReceived || 0), 0),
        orderCount: os.length,
        shortCount: b.status === 'received' ? os.filter((o) => o.status === 'purchased').length : 0,
      };
    });
}
