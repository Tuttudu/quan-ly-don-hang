import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import Dexie from 'dexie';
import { db, createDb } from '../src/lib/db/db.js';
import { STORES } from '../src/lib/db/schema.js';
import {
  createOrder, updateOrder, getOrderView, getOrderViews, addPayment, deletePayment, setOrderStatus, setItemActualCost,
  markOrdersPurchased, cancelOrder, canOverwriteCost,
} from '../src/lib/domain/orders.js';
import { estimateUnitCost, splitByStock, aggregateToBuy, formatToBuyText, isAwaitingPurchase } from '../src/lib/domain/proxy.js';
import { saveProduct } from '../src/lib/domain/catalog.js';
import { saveSettings } from '../src/lib/domain/settings.js';
import { getAvailableQty } from '../src/lib/domain/inventory.js';
import { applyMigrations } from '../src/lib/db/migrations.js';
import { exportBackup, restoreBackup, serializeBackup, parseBackup } from '../src/lib/domain/backup.js';
import { resetDb, seedBasic } from './helpers.js';

describe('mua hộ — hàm thuần', () => {
  it('giá vốn tạm tính = USD × tỷ giá + cân nặng × phí ship/kg', () => {
    const e = estimateUnitCost({ usdCents: 2000, rate: 25000, weightGrams: 400, shipPerKg: 250000 });
    expect(e.unitCost).toBe(500000 + 100000);
    expect(e.missingWeight).toBe(false);
  });
  it('thiếu cân nặng → chưa tính ship', () => {
    const e = estimateUnitCost({ usdCents: 2000, rate: 25000, weightGrams: null, shipPerKg: 250000 });
    expect(e.unitCost).toBe(500000);
    expect(e.missingWeight).toBe(true);
  });
  it('thiếu giá USD', () => {
    expect(estimateUnitCost({ usdCents: 0, rate: 25000 }).missingUsd).toBe(true);
  });
  it('tách theo tồn kho', () => {
    expect(splitByStock(3, 5)).toEqual({ fromStock: 3, toBuy: 0, kind: 'enough' });
    expect(splitByStock(3, 0)).toEqual({ fromStock: 0, toBuy: 3, kind: 'none' });
    expect(splitByStock(3, 1)).toEqual({ fromStock: 1, toBuy: 2, kind: 'partial' });
  });
  it('gộp danh sách cần mua theo sản phẩm + tổng USD', () => {
    const views = [
      { order: { type: 'proxy', status: 'new' }, items: [
        { source: 'proxy', productId: 1, productName: 'Omega 3', productSpec: 'lọ 120 viên', qty: 2, estUsdCents: 1500 },
        { source: 'stock', productId: 1, productName: 'Omega 3', qty: 1 },
      ] },
      { order: { type: 'proxy', status: 'deposited' }, items: [
        { source: 'proxy', productId: 1, productName: 'Omega 3', productSpec: 'lọ 120 viên', qty: 1, estUsdCents: 1500 },
        { source: 'proxy', productId: 2, productName: 'Vitamin D3', qty: 4, estUsdCents: 0 },
      ] },
    ];
    const agg = aggregateToBuy(views, [{ id: 1, brand: 'Kirkland' }]);
    expect(agg.rows.map((r) => [r.name, r.qty, r.usdCents])).toEqual([['Omega 3', 3, 4500], ['Vitamin D3', 4, 0]]);
    expect(agg.totalQty).toBe(7);
    expect(agg.totalUsdCents).toBe(4500);
    expect(agg.missingPrice).toBe(true);
    const text = formatToBuyText(agg, '2026-12-08');
    expect(text).toBe([
      'Cần mua (08/12/2026):',
      '- Kirkland Omega 3 — lọ 120 viên: 3 (~$45.00)',
      '- Vitamin D3: 4 (chưa có giá)',
      'Tổng: 7 món',
      'Tiền ước tính: ~$45.00 (chưa gồm sản phẩm chưa có giá)',
    ].join('\n'));
  });
  it('đơn chờ đặt mua', () => {
    expect(isAwaitingPurchase({ type: 'proxy', status: 'deposited' })).toBe(true);
    expect(isAwaitingPurchase({ type: 'proxy', status: 'purchased' })).toBe(false);
    expect(isAwaitingPurchase({ type: 'stock', status: 'new' })).toBe(false);
  });
});

describe('đơn mua hộ (DB)', () => {
  let s, vitD;
  beforeEach(async () => {
    await resetDb();
    s = await seedBasic(); // Omega 3: kho 8 cái
    await db.products.update(s.productId, { refPriceUsdCents: 1500, weightGrams: 200 });
    vitD = await saveProduct({ name: 'Vitamin D3', defaultPrice: 300000, refPriceUsdCents: 1000 }); // không có cân nặng, hết hàng
    await saveSettings({ defaultExchangeRate: 25000, shipPerKg: 300000 });
  });

  const base = (items, extra = {}) => ({ customerId: s.customerId, orderDate: '2026-12-08', items, ...extra });

  it('đơn vừa lấy từ kho vừa mua hộ: trừ kho dòng kho, dòng mua hộ lưu giá tạm tính cố định', async () => {
    const id = await createOrder(base([
      { productId: s.productId, qty: 2, unitPrice: 350000, source: 'stock' },
      { productId: s.productId, qty: 1, unitPrice: 350000, source: 'proxy' },
      { productId: vitD, qty: 2, unitPrice: 300000, source: 'proxy' },
    ]));
    const v = await getOrderView(id);
    expect(v.order.type).toBe('proxy');
    expect(v.order.status).toBe('new');
    expect(await getAvailableQty(s.productId)).toBe(6);
    const [stockLine, omegaProxy, vitProxy] = v.items;
    expect(stockLine.costTotal).toBe(200000);
    expect(omegaProxy).toMatchObject({ source: 'proxy', estRate: 25000, estShipPerKg: 300000, estWeightGrams: 200, unitCost: 375000 + 60000, costIsEstimate: true, costSource: 'estimate', shipmentItemId: null });
    expect(vitProxy).toMatchObject({ unitCost: 250000, estMissingWeight: true, costTotal: 500000 });
    expect(v.totals.costIsEstimate).toBe(true);

    // Đổi cài đặt sau khi tạo → dòng đã lưu không đổi
    await saveSettings({ defaultExchangeRate: 26000 });
    const again = await getOrderView(id);
    expect(again.items[1].unitCost).toBe(435000);
  });

  it('chỉ toàn hàng kho → vẫn là đơn hàng sẵn', async () => {
    const id = await createOrder(base([{ productId: s.productId, qty: 1, unitPrice: 350000 }]));
    expect((await getOrderView(id)).order.type).toBe('stock');
  });

  it('mua hộ không bị chặn bởi tồn kho', async () => {
    const id = await createOrder(base([{ productId: s.productId, qty: 20, unitPrice: 350000, source: 'proxy' }]));
    expect(await getAvailableQty(s.productId)).toBe(8);
    expect((await getOrderView(id)).items[0].qty).toBe(20);
  });

  it('nhập giá USD trên dòng khi sản phẩm chưa có → lưu luôn vào sản phẩm', async () => {
    const p = await saveProduct({ name: 'Collagen', defaultPrice: 500000 });
    const id = await createOrder(base([{ productId: p, qty: 1, unitPrice: 500000, source: 'proxy', estUsdCents: 2000 }]));
    expect((await getOrderView(id)).items[0].unitCost).toBe(500000);
    expect((await db.products.get(p)).refPriceUsdCents).toBe(2000);
  });

  it('Mới → Đã cọc tự chuyển khi có tiền; xoá giao dịch → về Mới', async () => {
    const id = await createOrder(base([{ productId: vitD, qty: 1, unitPrice: 300000, source: 'proxy' }]));
    const pid = await addPayment({ orderId: id, amount: 100000, kind: 'deposit', method: 'transfer', date: '2026-12-08' });
    expect((await getOrderView(id)).order.status).toBe('deposited');
    await deletePayment(pid);
    expect((await getOrderView(id)).order.status).toBe('new');
    await addPayment({ orderId: id, amount: 300000, kind: 'payment', method: 'cash', date: '2026-12-08' });
    expect((await getOrderView(id)).order.status).toBe('deposited');
  });

  it('ghi cọc ngay khi tạo → Đã cọc', async () => {
    const id = await createOrder(base([{ productId: vitD, qty: 1, unitPrice: 300000, source: 'proxy' }], {
      payment: { amount: 100000, kind: 'deposit', method: 'transfer' },
    }));
    expect((await getOrderView(id)).order.status).toBe('deposited');
  });

  it('luồng đầy đủ + nhập giá vốn thật khi Đã về (bỏ trống giữ tạm tính)', async () => {
    const id = await createOrder(base([
      { productId: s.productId, qty: 1, unitPrice: 350000, source: 'proxy' },
      { productId: vitD, qty: 2, unitPrice: 300000, source: 'proxy' },
    ], { payment: { amount: 200000, kind: 'deposit', method: 'transfer' } }));
    const [a, b] = (await getOrderView(id)).items;
    await setOrderStatus(id, 'purchased');
    await setOrderStatus(id, 'shipping');
    await setOrderStatus(id, 'arrived', { actualCosts: { [a.id]: 410000, [b.id]: null } });
    let v = await getOrderView(id);
    expect(v.order.status).toBe('arrived');
    expect(v.items[0]).toMatchObject({ unitCost: 410000, costSource: 'manual', costIsEstimate: false, actualUnitCost: 410000 });
    expect(v.items[1]).toMatchObject({ unitCost: 250000, costSource: 'estimate', costIsEstimate: true });
    expect(v.totals.costIsEstimate).toBe(true);
    expect(canOverwriteCost(v.items[0])).toBe(false);
    expect(canOverwriteCost(v.items[1])).toBe(true);

    await setItemActualCost(b.id, 240000);
    v = await getOrderView(id);
    expect(v.totals.costIsEstimate).toBe(false);
    expect(v.totals.cost).toBe(410000 + 480000);

    await setItemActualCost(b.id, null);
    expect((await getOrderView(id)).items[1].unitCost).toBe(250000);

    await setOrderStatus(id, 'delivered', { date: '2026-12-20' });
    await addPayment({ orderId: id, amount: 750000, kind: 'payment', method: 'cash', date: '2026-12-20' });
    expect((await getOrderView(id)).order.status).toBe('completed');
  });

  it('sửa dòng được khi Đã cọc, không được khi đã đặt mua; bỏ hết dòng mua hộ → thành hàng sẵn', async () => {
    const id = await createOrder(base([{ productId: vitD, qty: 1, unitPrice: 300000, source: 'proxy' }], {
      payment: { amount: 100000, kind: 'deposit', method: 'transfer' },
    }));
    await updateOrder(id, base([{ productId: s.productId, qty: 1, unitPrice: 350000, source: 'stock' }]));
    let v = await getOrderView(id);
    expect(v.order.type).toBe('stock');
    expect(v.order.status).toBe('new');
    expect(await getAvailableQty(s.productId)).toBe(7);

    await updateOrder(id, base([{ productId: vitD, qty: 2, unitPrice: 300000, source: 'proxy' }]));
    v = await getOrderView(id);
    expect(v.order.type).toBe('proxy');
    expect(v.order.status).toBe('deposited');
    expect(await getAvailableQty(s.productId)).toBe(8);

    await setOrderStatus(id, 'purchased');
    await expect(updateOrder(id, base([{ productId: vitD, qty: 3, unitPrice: 300000, source: 'proxy' }]))).rejects.toThrow(/đặt mua/);
    await updateOrder(id, base(undefined, { note: 'giao chiều' }));
    expect((await getOrderView(id)).order.note).toBe('giao chiều');
  });

  it('đánh dấu nhiều đơn đã đặt mua (bỏ qua đơn không hợp lệ)', async () => {
    const a = await createOrder(base([{ productId: vitD, qty: 1, unitPrice: 1, source: 'proxy' }]));
    const b = await createOrder(base([{ productId: vitD, qty: 1, unitPrice: 1, source: 'proxy' }], { payment: { amount: 1, kind: 'deposit', method: 'cash' } }));
    const c = await createOrder(base([{ productId: s.productId, qty: 1, unitPrice: 1 }]));
    expect(await markOrdersPurchased([a, b, c])).toBe(2);
    const views = await getOrderViews();
    const st = Object.fromEntries(views.map((v) => [v.order.id, v.order.status]));
    expect(st).toEqual({ [a]: 'purchased', [b]: 'purchased', [c]: 'new' });
  });

  it('huỷ đơn mua hộ chưa đặt mua: trả hàng kho, ghi hoàn cọc; đã đặt mua thì không huỷ được', async () => {
    const id = await createOrder(base([
      { productId: s.productId, qty: 2, unitPrice: 350000, source: 'stock' },
      { productId: vitD, qty: 1, unitPrice: 300000, source: 'proxy' },
    ], { payment: { amount: 300000, kind: 'deposit', method: 'transfer' } }));
    expect(await getAvailableQty(s.productId)).toBe(6);
    await cancelOrder(id, { refundAmount: 250000 });
    const v = await getOrderView(id);
    expect(v.order.status).toBe('cancelled');
    expect(v.order.cancel).toMatchObject({ stage: 'before_purchase', refundAmount: 250000, retainedFee: 50000 });
    expect(await getAvailableQty(s.productId)).toBe(8);

    const id2 = await createOrder(base([{ productId: vitD, qty: 1, unitPrice: 300000, source: 'proxy' }]));
    await setOrderStatus(id2, 'purchased');
    await expect(cancelOrder(id2)).rejects.toThrow(/đặt mua/);
  });
});

describe('migrate v2 + sao lưu', () => {
  beforeEach(resetDb);

  it('dòng đơn cũ (v1) được ghi rõ nguồn kho', () => {
    const out = applyMigrations({ orderItems: [{ id: 1, orderId: 1, qty: 1 }, { id: 2, source: 'stock' }] }, 1, 2);
    expect(out.orderItems).toEqual([
      { id: 1, orderId: 1, qty: 1, source: 'stock', costSource: 'stock', shipmentItemId: null },
      { id: 2, source: 'stock', costSource: 'stock', shipmentItemId: null },
    ]);
  });

  it('nâng cấp CSDL v1 đang có trên máy lên v2 (Dexie upgrade)', async () => {
    const name = 'upgrade-test';
    const old = new Dexie(name);
    old.version(1).stores(STORES[1]);
    await old.open();
    await old.orderItems.add({ id: 7, orderId: 1, productId: 1, qty: 2, unitPrice: 1, costTotal: 10 });
    old.close();
    const fresh = createDb(name);
    await fresh.open();
    expect(fresh.verno).toBe(2);
    expect(await fresh.orderItems.get(7)).toMatchObject({ qty: 2, costTotal: 10, source: 'stock', costSource: 'stock', shipmentItemId: null });
    fresh.close();
    await Dexie.delete(name);
  });

  it('khôi phục file sao lưu v1 → dữ liệu v2', async () => {
    const backup = {
      app: 'quan-ly-don-hang', schemaVersion: 1, exportedAt: '2026-12-01T00:00:00.000Z',
      data: { orders: [{ id: 1, type: 'stock', status: 'new', customerId: 1, orderDate: '2026-12-01' }], orderItems: [{ id: 5, orderId: 1, productId: 1, qty: 1, unitPrice: 1 }] },
    };
    await restoreBackup(backup, { keepSafetyCopy: false });
    expect(await db.orderItems.get(5)).toMatchObject({ source: 'stock', costSource: 'stock' });
  });

  it('xuất → khôi phục đơn mua hộ không mất trường', async () => {
    const s = await seedBasic();
    await saveSettings({ shipPerKg: 200000 });
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 1, unitPrice: 1, source: 'proxy', estUsdCents: 1000 }] });
    const before = await getOrderView(id);
    const { backup } = parseBackup(serializeBackup(await exportBackup()));
    await resetDb();
    await restoreBackup(backup, { keepSafetyCopy: false });
    const after = await getOrderView(id);
    expect(after.items).toEqual(before.items);
    expect(after.order).toEqual(before.order);
  });
});
