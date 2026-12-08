// Công nợ: theo khách, danh sách "Chưa thu tiền", thu nợ gộp.
import { db } from '../db/db.js';
import { todayISO, daysBetween, formatVnd } from './format.js';
import { syncAutoStatus, getOrderViews } from './orders.js';

const isDelivered = (o) => o.status === 'delivered' || o.status === 'completed';

/**
 * Số dư của một khách từ danh sách view đơn hàng.
 *  owed     còn nợ: đơn đã giao mà chưa thu đủ
 *  pending  còn phải thu của đơn chưa giao
 *  overpaid tổng khách trả dư
 *  deposits tiền khách đã trả cho đơn chưa giao (tiền cọc đang giữ)
 */
export function customerBalance(views, customerId) {
  const r = { owed: 0, pending: 0, overpaid: 0, deposits: 0, orderCount: 0, totalBought: 0 };
  for (const v of views) {
    if (v.order.customerId !== customerId) continue;
    r.orderCount++;
    if (v.order.status === 'cancelled') continue;
    r.totalBought += v.totals.total;
    r.overpaid += v.totals.overpaid;
    if (isDelivered(v.order)) r.owed += v.totals.remaining;
    else {
      r.pending += v.totals.remaining;
      r.deposits += v.totals.paid;
    }
  }
  return r;
}

export function allCustomerBalances(views) {
  const ids = new Set(views.map((v) => v.order.customerId));
  const m = new Map();
  for (const id of ids) m.set(id, customerBalance(views, id));
  return m;
}

/** Đơn đã giao còn nợ, nợ lâu nhất lên đầu. */
export function unpaidDelivered(views, today = todayISO()) {
  return views
    .filter((v) => isDelivered(v.order) && v.totals.remaining > 0)
    .map((v) => ({ ...v, daysOwed: daysBetween(v.order.deliveredAt || v.order.orderDate, today) }))
    .sort((a, b) => b.daysOwed - a.daysOwed || a.order.id - b.order.id);
}

/** Các đơn còn phải thu của khách, theo thứ tự trả nợ: đơn đã giao (giao trước trả trước) rồi tới đơn chưa giao (đặt trước trả trước). */
export function openOrdersForCustomer(views, customerId) {
  const open = views.filter((v) => v.order.customerId === customerId && v.order.status !== 'cancelled' && v.totals.remaining > 0);
  const key = (v) => [isDelivered(v.order) ? 0 : 1, (isDelivered(v.order) ? v.order.deliveredAt : v.order.orderDate) || '', v.order.id];
  return open.sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    return 0;
  });
}

/**
 * Chia một khoản tiền vào các đơn (hàm thuần).
 * @returns { allocations: [{ orderId, remaining, amount }], leftover }
 */
export function planBulkPayment(openViews, amount) {
  let left = Math.max(0, Math.round(amount || 0));
  const allocations = openViews.map((v) => {
    const take = Math.min(left, v.totals.remaining);
    left -= take;
    return { orderId: v.order.id, remaining: v.totals.remaining, amount: take };
  });
  return { allocations, leftover: left };
}

/** Ghi thu nợ gộp: mỗi đơn một giao dịch "Thanh toán". Số tiền từng đơn không vượt quá số còn nợ. */
export async function applyBulkPayment(customerId, allocations, { date = todayISO(), method = 'transfer', note = '' } = {}) {
  const rows = allocations.filter((a) => Math.round(a.amount) > 0);
  if (!rows.length) throw new Error('Chưa có số tiền nào để ghi.');
  return db.transaction('rw', db.orders, db.orderItems, db.payments, db.customers, async () => {
    const views = await getOrderViews();
    for (const a of rows) {
      const v = views.find((x) => x.order.id === a.orderId);
      if (!v || v.order.customerId !== customerId) throw new Error(`Đơn #${a.orderId} không thuộc khách này.`);
      const amount = Math.round(a.amount);
      if (amount > v.totals.remaining) throw new Error(`Đơn #${a.orderId} chỉ còn nợ ${formatVnd(v.totals.remaining)}, không thể ghi ${formatVnd(amount)}.`);
      await db.payments.add({
        orderId: a.orderId, customerId, date, amount, kind: 'payment', method,
        note: note || 'Thu nợ gộp', createdAt: Date.now(),
      });
      await syncAutoStatus(a.orderId);
    }
    return rows.length;
  });
}
