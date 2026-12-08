// Báo cáo lời lỗ theo tháng.
import { lineCost } from './orders.js';

/** month: "yyyy-mm". views: getOrderViews(). Tính theo ngày đặt đơn. */
export function monthlyReport(views, month, { products = [], estimateUnitCost = null } = {}) {
  const inMonth = views.filter((v) => v.order.orderDate.slice(0, 7) === month);
  const active = inMonth.filter((v) => v.order.status !== 'cancelled');
  const cancelled = inMonth.filter((v) => v.order.status === 'cancelled');

  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const revenue = sum(active, (v) => v.totals.subtotal - v.totals.discount);
  const cost = sum(active, (v) => v.totals.cost);
  const shipByMe = sum(active, (v) => (v.order.shippingPaidBy === 'me' ? v.totals.shippingFee : 0));
  const cancelledResult = sum(cancelled, (v) => v.totals.profit);
  const profit = sum(active, (v) => v.totals.profit) + cancelledResult;

  // Lời theo sản phẩm (tiền bán − giá vốn của dòng; không chia giảm giá / phí ship)
  const byProduct = new Map();
  for (const v of active) {
    for (const i of v.items) {
      if (!byProduct.has(i.productId)) byProduct.set(i.productId, { productId: i.productId, name: i.productName, spec: i.productSpec, qty: 0, revenue: 0, cost: 0, estimate: false, missing: false });
      const r = byProduct.get(i.productId);
      r.qty += i.qty;
      r.revenue += i.qty * i.unitPrice;
      const c = lineCost(i);
      if (c.known) r.cost += c.cost;
      else {
        const e = estimateUnitCost?.(i);
        if (e) {
          r.cost += e * i.qty;
          r.estimate = true;
        } else r.missing = true;
      }
    }
  }
  const productRows = [...byProduct.values()].map((r) => ({ ...r, profit: r.revenue - r.cost })).sort((a, b) => b.profit - a.profit);

  // Số liệu hiện tại (không theo tháng)
  const open = views.filter((v) => ['new', 'purchased', 'ready'].includes(v.order.status));
  const depositHeld = sum(open, (v) => Math.max(v.totals.paid, 0));
  const codPending = sum(views.filter((v) => v.order.status === 'sent'), (v) => v.totals.cod);
  const stockValue = products.reduce((s, p) => s + (p.stockQty > 0 && p.lastCost ? p.stockQty * p.lastCost : 0), 0);
  const stockNoCost = products.some((p) => p.stockQty > 0 && p.lastCost == null);

  return {
    month,
    orderCount: active.length,
    cancelledCount: cancelled.filter((v) => v.order.cancelReason !== 'returned').length,
    returnedCount: cancelled.filter((v) => v.order.cancelReason === 'returned').length,
    revenue,
    cost,
    shipByMe,
    cancelledResult,
    profit,
    costIsEstimate: active.some((v) => v.totals.costIsEstimate),
    costMissing: active.some((v) => !v.totals.costKnown),
    productRows,
    depositHeld,
    codPending,
    stockValue,
    stockNoCost,
  };
}
