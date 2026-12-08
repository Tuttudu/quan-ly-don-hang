import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/lib/db/db.js';
import {
  computeOrder, createStockOrder, getOrderView, addPayment, deletePayment, setOrderStatus, cancelStockOrder, refundOverpaid, updateStockOrder,
} from '../src/lib/domain/orders.js';
import { resetDb, seedBasic } from './helpers.js';

describe('computeOrder (thuần)', () => {
  const items = [
    { qty: 2, unitPrice: 300000, costTotal: 200000 },
    { qty: 1, unitPrice: 150000, unitCost: 90000 },
  ];
  it('tổng tiền, đã trả, còn phải thu, lời', () => {
    const t = computeOrder(
      { status: 'new', discount: 50000, shippingFee: 30000, shippingPaidBy: 'customer' },
      items,
      [
        { kind: 'deposit', amount: 200000 },
        { kind: 'payment', amount: 300000 },
        { kind: 'refund', amount: 100000 },
      ],
    );
    expect(t.subtotal).toBe(750000);
    expect(t.total).toBe(750000 - 50000 + 30000);
    expect(t.paid).toBe(400000);
    expect(t.remaining).toBe(330000);
    expect(t.overpaid).toBe(0);
    expect(t.cost).toBe(290000);
    expect(t.profit).toBe(750000 - 50000 - 290000); // phí giao khách trả không tính vào lời
  });
  it('phí giao mình chịu: không cộng vào tiền khách, trừ vào lời', () => {
    const t = computeOrder({ status: 'new', discount: 0, shippingFee: 30000, shippingPaidBy: 'me' }, items, []);
    expect(t.total).toBe(750000);
    expect(t.profit).toBe(750000 - 290000 - 30000);
  });
  it('khách trả dư', () => {
    const t = computeOrder({ status: 'new' }, [{ qty: 1, unitPrice: 100000 }], [{ kind: 'payment', amount: 120000 }]);
    expect(t.remaining).toBe(0);
    expect(t.overpaid).toBe(20000);
  });
  it('đơn huỷ: không còn nợ, lời = tiền giữ lại', () => {
    const t = computeOrder(
      { status: 'cancelled' },
      items,
      [{ kind: 'deposit', amount: 200000 }, { kind: 'refund', amount: 150000 }],
    );
    expect(t.remaining).toBe(0);
    expect(t.total).toBe(0);
    expect(t.profit).toBe(50000);
  });
});

describe('đơn hàng sẵn (DB)', () => {
  let s;
  beforeEach(async () => {
    await resetDb();
    s = await seedBasic();
  });

  it('ghi tiền ngay khi tạo đơn, và nhớ sản phẩm hay bán', async () => {
    const id = await createStockOrder({
      customerId: s.customerId,
      items: [{ productId: s.productId, qty: 1, unitPrice: 350000 }],
      payment: { amount: 350000, kind: 'payment', method: 'transfer' },
    });
    const v = await getOrderView(id);
    expect(v.totals.paid).toBe(350000);
    expect(v.totals.remaining).toBe(0);
    expect(v.payments[0].customerId).toBe(s.customerId);
    expect((await db.products.get(s.productId)).saleCount).toBe(1);
  });

  it('giao xong + thu đủ thì tự Hoàn tất; hoàn tiền lại thì quay về Đã giao', async () => {
    const id = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 1, unitPrice: 350000 }] });
    await setOrderStatus(id, 'delivered', { date: '2026-12-01' });
    let o = await db.orders.get(id);
    expect(o.status).toBe('delivered');
    expect(o.deliveredAt).toBe('2026-12-01');
    const pid = await addPayment({ orderId: id, amount: 350000, kind: 'payment', method: 'cash' });
    expect((await db.orders.get(id)).status).toBe('completed');
    await deletePayment(pid);
    expect((await db.orders.get(id)).status).toBe('delivered');
  });

  it('đã thu đủ trước rồi mới giao → Hoàn tất luôn', async () => {
    const id = await createStockOrder({
      customerId: s.customerId,
      items: [{ productId: s.productId, qty: 1, unitPrice: 350000 }],
      payment: { amount: 350000, kind: 'payment', method: 'transfer' },
    });
    await setOrderStatus(id, 'delivered');
    expect((await db.orders.get(id)).status).toBe('completed');
  });

  it('bấm Hoàn tất khi còn nợ: phải chọn xoá nợ (ghi vào giảm giá)', async () => {
    const id = await createStockOrder({
      customerId: s.customerId,
      items: [{ productId: s.productId, qty: 1, unitPrice: 350000 }],
      payment: { amount: 340000, kind: 'payment', method: 'transfer' },
    });
    await setOrderStatus(id, 'delivered');
    await expect(setOrderStatus(id, 'completed')).rejects.toThrow(/chưa thu/);
    await setOrderStatus(id, 'completed', { writeOffRemaining: true });
    const v = await getOrderView(id);
    expect(v.order.status).toBe('completed');
    expect(v.order.discount).toBe(10000);
    expect(v.totals.remaining).toBe(0);
  });

  it('quay lại trạng thái Mới thì xoá ngày giao', async () => {
    const id = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 1, unitPrice: 1 }] });
    await setOrderStatus(id, 'delivered');
    await setOrderStatus(id, 'new');
    expect((await db.orders.get(id)).deliveredAt).toBe(null);
  });

  it('huỷ đơn, giữ lại một phần làm phí', async () => {
    const id = await createStockOrder({
      customerId: s.customerId,
      items: [{ productId: s.productId, qty: 1, unitPrice: 350000 }],
      payment: { amount: 100000, kind: 'deposit', method: 'transfer' },
    });
    await expect(cancelStockOrder(id, { refundAmount: 200000 })).rejects.toThrow();
    await cancelStockOrder(id, { refundAmount: 70000, reason: 'Khách đổi ý' });
    const v = await getOrderView(id);
    expect(v.order.status).toBe('cancelled');
    expect(v.order.cancel.retainedFee).toBe(30000);
    expect(v.totals.profit).toBe(30000);
    expect(v.totals.remaining).toBe(0);
  });

  it('không huỷ được đơn đã giao (giai đoạn 1)', async () => {
    const id = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 1, unitPrice: 1 }] });
    await setOrderStatus(id, 'delivered');
    await expect(cancelStockOrder(id)).rejects.toThrow();
  });

  it('không sửa sản phẩm của đơn đã giao, nhưng sửa giảm giá được', async () => {
    const id = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 1, unitPrice: 100000 }] });
    await setOrderStatus(id, 'delivered');
    await expect(
      updateStockOrder(id, { customerId: s.customerId, items: [{ productId: s.productId, qty: 2, unitPrice: 1 }] }),
    ).rejects.toThrow();
    await updateStockOrder(id, { customerId: s.customerId, discount: 5000 });
    expect((await getOrderView(id)).totals.total).toBe(95000);
  });

  it('hoàn tiền dư', async () => {
    const id = await createStockOrder({
      customerId: s.customerId,
      items: [{ productId: s.productId, qty: 1, unitPrice: 100000 }],
      payment: { amount: 150000, kind: 'payment', method: 'cash' },
    });
    expect((await getOrderView(id)).totals.overpaid).toBe(50000);
    await refundOverpaid(id, { method: 'cash' });
    const v = await getOrderView(id);
    expect(v.totals.overpaid).toBe(0);
    expect(v.totals.paid).toBe(100000);
  });

  it('không cho hoàn nhiều hơn số đã trả', async () => {
    const id = await createStockOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 1, unitPrice: 100000 }] });
    await expect(addPayment({ orderId: id, amount: 1, kind: 'refund', method: 'cash' })).rejects.toThrow();
  });
});
