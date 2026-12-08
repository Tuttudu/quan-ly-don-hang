import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/lib/db/db.js';
import {
  planFifo, InsufficientStockError, getAvailableQty, updateLot, adjustLot, deleteLot, getInventory,
} from '../src/lib/domain/inventory.js';
import { createStockOrder, updateStockOrder, cancelStockOrder, getOrderView } from '../src/lib/domain/orders.js';
import { resetDb, seedBasic } from './helpers.js';

describe('planFifo (thuần)', () => {
  const lots = [
    { id: 2, qtyRemaining: 5, unitCost: 120, receivedDate: '2026-11-01', status: 'available' },
    { id: 1, qtyRemaining: 3, unitCost: 100, receivedDate: '2026-10-01', status: 'available' },
    { id: 3, qtyRemaining: 9, unitCost: 90, receivedDate: '2026-09-01', status: 'incoming' },
    { id: 4, qtyRemaining: 0, unitCost: 80, receivedDate: '2026-08-01', status: 'available' },
  ];
  it('lấy lô cũ nhất trước, bỏ qua lô đang về và lô hết', () => {
    expect(planFifo(lots, 4)).toEqual([
      { lotId: 1, qty: 3, unitCost: 100 },
      { lotId: 2, qty: 1, unitCost: 120 },
    ]);
  });
  it('cùng ngày thì lô nhập trước (id nhỏ) trước', () => {
    const same = [
      { id: 7, qtyRemaining: 1, unitCost: 2, receivedDate: '2026-01-01', status: 'available' },
      { id: 6, qtyRemaining: 1, unitCost: 1, receivedDate: '2026-01-01', status: 'available' },
    ];
    expect(planFifo(same, 1)[0].lotId).toBe(6);
  });
  it('ưu tiên lô người dùng chọn', () => {
    expect(planFifo(lots, 6, { preferredLotId: 2 })).toEqual([
      { lotId: 2, qty: 5, unitCost: 120 },
      { lotId: 1, qty: 1, unitCost: 100 },
    ]);
  });
  it('không cho bán quá tồn (lô đang về không tính)', () => {
    expect(() => planFifo(lots, 9, { productName: 'X' })).toThrow(InsufficientStockError);
    try {
      planFifo(lots, 9);
    } catch (e) {
      expect(e.available).toBe(8);
    }
  });
  it('số lượng phải nguyên dương', () => {
    expect(() => planFifo(lots, 0)).toThrow();
    expect(() => planFifo(lots, 1.5)).toThrow();
  });
});

describe('trừ kho FIFO và giá vốn (DB)', () => {
  let s;
  beforeEach(async () => {
    await resetDb();
    s = await seedBasic();
  });

  it('bán 4 cái: lấy 3 lô cũ + 1 lô mới, giá vốn = 3×100k + 1×120k', async () => {
    const orderId = await createStockOrder({
      customerId: s.customerId,
      items: [{ productId: s.productId, qty: 4, unitPrice: 350000 }],
    });
    const v = await getOrderView(orderId);
    expect(v.items[0].costTotal).toBe(420000);
    expect(v.items[0].unitCost).toBe(105000);
    expect(v.totals.cost).toBe(420000);
    expect(v.totals.profit).toBe(4 * 350000 - 420000);
    expect((await db.stockLots.get(s.oldLot)).qtyRemaining).toBe(0);
    expect((await db.stockLots.get(s.newLot)).qtyRemaining).toBe(4);
    expect(await getAvailableQty(s.productId)).toBe(4);
  });

  it('bán quá tồn thì báo lỗi và KHÔNG ghi gì cả', async () => {
    await expect(
      createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 9, unitPrice: 1 }] }),
    ).rejects.toThrow(/Không đủ hàng/);
    expect(await db.orders.count()).toBe(0);
    expect(await db.orderItems.count()).toBe(0);
    expect(await db.lotAllocations.count()).toBe(0);
    expect(await getAvailableQty(s.productId)).toBe(8);
  });

  it('hai dòng cùng sản phẩm trong một đơn vẫn trừ đúng', async () => {
    const orderId = await createStockOrder({
      customerId: s.customerId,
      items: [
        { productId: s.productId, qty: 2, unitPrice: 1 },
        { productId: s.productId, qty: 2, unitPrice: 1 },
      ],
    });
    const v = await getOrderView(orderId);
    expect(v.items.map((i) => i.costTotal)).toEqual([200000, 100000 + 120000]);
  });

  it('sửa đơn: trả kho cũ rồi trừ lại theo số lượng mới', async () => {
    const orderId = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 4, unitPrice: 1 }] });
    await updateStockOrder(orderId, { customerId: s.customerId, items: [{ productId: s.productId, qty: 2, unitPrice: 1 }] });
    expect(await getAvailableQty(s.productId)).toBe(6);
    expect((await db.stockLots.get(s.oldLot)).qtyRemaining).toBe(1);
    const v = await getOrderView(orderId);
    expect(v.totals.cost).toBe(200000);
    expect(await db.lotAllocations.count()).toBe(1);
  });

  it('sửa đơn thành số lượng quá tồn thì giữ nguyên đơn cũ', async () => {
    const orderId = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 4, unitPrice: 1 }] });
    await expect(
      updateStockOrder(orderId, { customerId: s.customerId, items: [{ productId: s.productId, qty: 99, unitPrice: 1 }] }),
    ).rejects.toThrow();
    expect(await getAvailableQty(s.productId)).toBe(4);
    expect((await getOrderView(orderId)).items[0].qty).toBe(4);
  });

  it('huỷ đơn: hàng về đúng lô cũ', async () => {
    const orderId = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 4, unitPrice: 1 }] });
    await cancelStockOrder(orderId);
    expect((await db.stockLots.get(s.oldLot)).qtyRemaining).toBe(3);
    expect((await db.stockLots.get(s.newLot)).qtyRemaining).toBe(5);
    expect(await db.lotAllocations.count()).toBe(0);
    expect((await db.orders.get(orderId)).status).toBe('cancelled');
  });

  it('sửa giá vốn lô thì giá vốn đơn đã bán từ lô đó cập nhật theo', async () => {
    const orderId = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 4, unitPrice: 1 }] });
    await updateLot(s.oldLot, { unitCost: 90000 });
    const v = await getOrderView(orderId);
    expect(v.items[0].costTotal).toBe(3 * 90000 + 120000);
  });

  it('điều chỉnh lô (hàng hỏng) ghi lại lỗ', async () => {
    await adjustLot(s.newLot, { qtyDelta: -2, reason: 'Vỡ lọ' });
    expect((await db.stockLots.get(s.newLot)).qtyRemaining).toBe(3);
    const adj = await db.stockAdjustments.toArray();
    expect(adj[0].costVnd).toBe(240000);
    await expect(adjustLot(s.newLot, { qtyDelta: -10 })).rejects.toThrow();
  });

  it('không xoá được lô đã bán', async () => {
    await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 1, unitPrice: 1 }] });
    await expect(deleteLot(s.oldLot)).rejects.toThrow();
    await deleteLot(s.newLot);
    expect(await db.stockLots.get(s.newLot)).toBeUndefined();
  });

  it('tóm tắt kho: tổng, giá trị, lô tồn lâu, sắp hết hạn', async () => {
    await updateLot(s.newLot, { expiryDate: '2027-01-31' });
    const inv = await getInventory({ staleDays: 30, expiryWarnDays: 90, today: '2026-12-08' });
    expect(inv).toHaveLength(1);
    const row = inv[0];
    expect(row.totalQty).toBe(8);
    expect(row.totalValue).toBe(3 * 100000 + 5 * 120000);
    expect(row.lots[0].stale).toBe(true); // vào 01/10 → 68 ngày
    expect(row.lots[1].stale).toBe(true); // vào 01/11 → 37 ngày
    expect(row.lots[1].expiring).toBe(true);
    expect(row.hasExpiring).toBe(true);
  });
});
