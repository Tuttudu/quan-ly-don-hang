import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/lib/db/db.js';
import { createOrder, getOrderView, getOrderViews, cancelOrder } from '../src/lib/domain/orders.js';
import {
  pickGomOrders, aggregateNeeds, formatBuyText, createBatch, computeBatchCosts, allocateBatch, receiveBatch, updateBatchCosts, deferOrder, defaultGomRange,
} from '../src/lib/domain/batches.js';
import { monthlyReport } from '../src/lib/domain/reports.js';
import { resetDb, seedBasic } from './helpers.js';

async function seedOrders(s) {
  // đơn 1 (sớm nhất): 3 Omega, lấy 2 từ kho dư → cần mua 1; + 1 Vitamin D
  const o1 = await createOrder({ customerId: s.customerId, orderDate: '2026-12-01', items: [{ productId: s.omega, qty: 3, unitPrice: 350000, fromStockQty: 2 }, { productId: s.vitD, qty: 1, unitPrice: 250000 }] });
  // đơn 2: 2 Vitamin D
  const o2 = await createOrder({ customerId: s.customer2, orderDate: '2026-12-02', items: [{ productId: s.vitD, qty: 2, unitPrice: 250000 }] });
  // đơn 3: 1 Omega
  const o3 = await createOrder({ customerId: s.customer2, orderDate: '2026-12-03', items: [{ productId: s.omega, qty: 1, unitPrice: 350000 }] });
  return { o1, o2, o3 };
}

describe('gom đơn', () => {
  beforeEach(resetDb);

  it('gộp theo sản phẩm: tổng đặt − đã lấy kho dư = cần mua', async () => {
    const s = await seedBasic();
    await seedOrders(s);
    const views = pickGomOrders(await getOrderViews(), { from: '2026-12-01', to: '2026-12-08' });
    expect(views).toHaveLength(3);
    const agg = aggregateNeeds(views, await db.products.toArray());
    const omega = agg.rows.find((r) => r.productId === s.omega);
    expect(omega).toMatchObject({ ordered: 4, fromStock: 2, need: 2 });
    expect(agg.rows.find((r) => r.productId === s.vitD).need).toBe(3);
    expect(agg.totalQty).toBe(5);
    expect(agg.totalUsdCents).toBe(2 * 1000 + 3 * 800);
    expect(formatBuyText(agg, '2026-12-08')).toBe('Cần mua (08/12/2026):\n- Vitamin D3 — lọ 300 viên: 3\n- Omega 3 — lọ 120 viên: 2\nTổng: 5 món · Ước tính ~$44');
  });

  it('lọc theo khoảng ngày; đơn bỏ tích được giữ lại cho đợt sau', async () => {
    const s = await seedBasic();
    const { o1, o2, o3 } = await seedOrders(s);
    expect(pickGomOrders(await getOrderViews(), { from: '2026-12-02', to: '2026-12-02' }).map((v) => v.order.id)).toEqual([o2]);
    await createBatch({ orderIds: [o1, o2], skippedIds: [o3], from: '2026-12-01', to: '2026-12-03', date: '2026-12-04' });
    expect((await db.orders.get(o1)).status).toBe('purchased');
    expect(await defaultGomRange('2026-12-10')).toEqual({ from: '2026-12-04', to: '2026-12-10' });
    // o3 đặt trước khoảng mặc định nhưng vẫn được gom vì đã để lại
    const next = pickGomOrders(await getOrderViews(), await defaultGomRange('2026-12-10'));
    expect(next.map((v) => v.order.id)).toEqual([o3]);
  });
});

describe('nhận hàng', () => {
  beforeEach(resetDb);

  it('giá vốn/cái = USD × tỷ giá + phí ship chia theo số lượng hoặc cân nặng', () => {
    const items = [
      { qtyReceived: 2, usdCents: 1000, weightGrams: 300 },
      { qtyReceived: 2, usdCents: 800, weightGrams: 100 },
    ];
    expect(computeBatchCosts({ items, rate: 25000, shipFeeVnd: 200000, shipSplit: 'qty' }).units).toEqual([300000, 250000]);
    // theo cân nặng: tổng 800g → 250 đ/g
    expect(computeBatchCosts({ items, rate: 25000, shipFeeVnd: 200000, shipSplit: 'weight' }).units).toEqual([250000 + 75000, 200000 + 25000]);
    // thiếu cân nặng → quay về chia theo số lượng
    const r = computeBatchCosts({ items: [{ qtyReceived: 1, usdCents: 100 }, { qtyReceived: 1, usdCents: 100, weightGrams: 5 }], rate: 25000, shipFeeVnd: 10000, shipSplit: 'weight' });
    expect(r.weightFallback).toBe(true);
    expect(r.units).toEqual([30000, 30000]);
    // sửa tay
    expect(computeBatchCosts({ items: [{ qtyReceived: 1, usdCents: 100, unitCostManual: 12345 }], rate: 1 }).units).toEqual([12345]);
  });

  it('phân hàng: đơn đặt trước được trước', () => {
    const orders = [
      { order: { id: 2, orderDate: '2026-12-02' }, items: [{ id: 21, productId: 1, qty: 2 }] },
      { order: { id: 1, orderDate: '2026-12-01' }, items: [{ id: 11, productId: 1, qty: 2 }] },
    ];
    const { alloc, surplus, complete } = allocateBatch(orders, new Map([[1, 3]]));
    expect(alloc).toEqual([{ orderItemId: 11, orderId: 1, productId: 1, qty: 2 }, { orderItemId: 21, orderId: 2, productId: 1, qty: 1 }]);
    expect([...complete]).toEqual([1]);
    expect(surplus.size).toBe(0);
  });

  it('nhận thiếu / dư: đơn đủ → Đã có hàng có giá vốn; đơn thiếu giữ Đã đặt mua; dư → kho dư', async () => {
    const s = await seedBasic();
    const { o1, o2, o3 } = await seedOrders(s);
    const batchId = await createBatch({ orderIds: [o1, o2, o3], from: '2026-12-01', to: '2026-12-03', date: '2026-12-04' });
    const bis = await db.batchItems.where('batchId').equals(batchId).toArray();
    const bOmega = bis.find((b) => b.productId === s.omega);
    const bVit = bis.find((b) => b.productId === s.vitD);
    expect(bOmega.qtyNeeded).toBe(2);
    expect(bVit.qtyNeeded).toBe(3);

    // Omega về 4 (dư 2), Vitamin D về 2 (thiếu 1) — phí ship 120.000 chia 6 cái = 20.000/cái
    const res = await receiveBatch(batchId, {
      receivedDate: '2026-12-10',
      rate: 25000,
      shipFeeVnd: 120000,
      shipSplit: 'qty',
      items: [
        { id: bOmega.id, productId: s.omega, qtyReceived: 4, usdCents: 1000 },
        { id: bVit.id, productId: s.vitD, qtyReceived: 2, usdCents: 800 },
      ],
    });
    expect(res).toMatchObject({ completeOrders: 2, shortOrders: 1 });

    const v1 = await getOrderView(o1);
    expect(v1.order.status).toBe('ready');
    // dòng Omega: 2 cái từ kho dư (300k) + 1 cái mua (270k)
    expect(v1.items.find((i) => i.productId === s.omega)).toMatchObject({ receivedQty: 1, buyCostTotal: 270000, stockCostTotal: 600000 });
    expect(v1.totals.costKnown).toBe(true);
    expect(v1.totals.cost).toBe(600000 + 270000 + 220000);
    expect(v1.totals.profit).toBe(1050000 + 250000 - 1090000);

    // đơn 2 cần 2 Vitamin D, chỉ còn 1 → thiếu
    const v2 = await getOrderView(o2);
    expect(v2.order.status).toBe('purchased');
    expect(v2.items[0].receivedQty).toBe(1);
    expect((await getOrderView(o3)).order.status).toBe('ready');

    // dư 2 Omega → kho dư, giá vốn gần nhất = 270k
    const p = await db.products.get(s.omega);
    expect(p).toMatchObject({ stockQty: 2, lastCost: 270000, lastStockInAt: '2026-12-10' });

    // sửa giá vốn sau khi nhận: tỷ giá 26.000 → Omega 280k
    await updateBatchCosts(batchId, { rate: 26000, shipFeeVnd: 120000, shipSplit: 'qty' });
    expect((await getOrderView(o1)).items.find((i) => i.productId === s.omega).buyCostTotal).toBe(280000);
    expect((await db.products.get(s.omega)).lastCost).toBe(280000);

    // chuyển đơn thiếu sang đợt sau: về Mới, chỉ còn cần mua 1
    await deferOrder(o2);
    const again = pickGomOrders(await getOrderViews(), { from: '2026-12-20', to: '2026-12-20' });
    expect(again.map((v) => v.order.id)).toEqual([o2]);
    expect(aggregateNeeds(again, await db.products.toArray()).totalQty).toBe(1);
  });

  it('đơn bị huỷ trước khi hàng về: phần của đơn thành hàng dư', async () => {
    const s = await seedBasic();
    const { o2 } = await seedOrders(s);
    const batchId = await createBatch({ orderIds: [o2], date: '2026-12-04' });
    await cancelOrder(o2, { refundAmount: 0 });
    const [bi] = await db.batchItems.where('batchId').equals(batchId).toArray();
    await receiveBatch(batchId, { rate: 25000, items: [{ id: bi.id, productId: s.vitD, qtyReceived: 2, usdCents: 800 }] });
    expect((await db.products.get(s.vitD)).stockQty).toBe(2);
  });
});

describe('báo cáo tháng', () => {
  beforeEach(resetDb);

  it('doanh thu, giá vốn, lời, số đơn huỷ, giá trị kho', async () => {
    const s = await seedBasic();
    const a = await createOrder({ customerId: s.customerId, orderDate: '2026-12-01', items: [{ productId: s.omega, qty: 1, unitPrice: 350000, fromStockQty: 1 }], discount: 10000, shippingFee: 30000, shippingPaidBy: 'me' });
    const b = await createOrder({ customerId: s.customerId, orderDate: '2026-12-05', items: [{ productId: s.vitD, qty: 1, unitPrice: 250000 }], payment: { amount: 100000, kind: 'deposit' } });
    await cancelOrder(b, { refundAmount: 0 });
    await createOrder({ customerId: s.customerId, orderDate: '2026-11-30', items: [{ productId: s.vitD, qty: 1, unitPrice: 1 }] });
    const r = monthlyReport(await getOrderViews(), '2026-12', { products: await db.products.toArray() });
    expect(r.orderCount).toBe(1);
    expect(r.cancelledCount).toBe(1);
    expect(r.revenue).toBe(340000);
    expect(r.cost).toBe(300000);
    expect(r.profit).toBe(340000 - 300000 - 30000 + 100000);
    expect(r.stockValue).toBe(300000); // 1 Omega còn lại × 300k
    expect(a).toBeGreaterThan(0);
  });
});
