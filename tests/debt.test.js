import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/lib/db/db.js';
import { createStockOrder, setOrderStatus, getOrderViews, getOrderView } from '../src/lib/domain/orders.js';
import { customerBalance, unpaidDelivered, openOrdersForCustomer, planBulkPayment, applyBulkPayment } from '../src/lib/domain/debt.js';
import { saveCustomer } from '../src/lib/domain/catalog.js';
import { resetDb, seedBasic } from './helpers.js';

describe('công nợ', () => {
  let s, a, b, c;
  beforeEach(async () => {
    await resetDb();
    s = await seedBasic();
    const item = (price) => [{ productId: s.productId, qty: 1, unitPrice: price }];
    // a: giao 20/11, nợ 300k ; b: giao 01/12, trả 50k còn nợ 150k ; c: chưa giao, cọc 100k còn 100k
    a = await createStockOrder({ customerId: s.customerId, orderDate: '2026-11-18', items: item(300000) });
    b = await createStockOrder({
      customerId: s.customerId, orderDate: '2026-11-25', items: item(200000),
      payment: { amount: 50000, kind: 'deposit', method: 'cash' },
    });
    c = await createStockOrder({
      customerId: s.customerId, orderDate: '2026-12-05', items: item(200000),
      payment: { amount: 100000, kind: 'deposit', method: 'cash' },
    });
    await setOrderStatus(a, 'delivered', { date: '2026-11-20' });
    await setOrderStatus(b, 'delivered', { date: '2026-12-01' });
  });

  it('số dư khách: còn nợ (đã giao), còn phải thu (chưa giao), cọc đang giữ', async () => {
    const bal = customerBalance(await getOrderViews(), s.customerId);
    expect(bal.owed).toBe(450000);
    expect(bal.pending).toBe(100000);
    expect(bal.deposits).toBe(100000);
    expect(bal.orderCount).toBe(3);
  });

  it('đơn huỷ không tính vào nợ', async () => {
    const other = await saveCustomer({ name: 'Anh Minh' });
    const id = await createStockOrder({ customerId: other, items: [{ productId: s.productId, qty: 1, unitPrice: 999 }] });
    const { cancelStockOrder } = await import('../src/lib/domain/orders.js');
    await cancelStockOrder(id);
    const bal = customerBalance(await getOrderViews(), other);
    expect(bal.owed + bal.pending).toBe(0);
  });

  it('danh sách Chưa thu tiền: chỉ đơn đã giao, nợ lâu nhất lên đầu', async () => {
    const list = unpaidDelivered(await getOrderViews(), '2026-12-08');
    expect(list.map((v) => v.order.id)).toEqual([a, b]);
    expect(list.map((v) => v.daysOwed)).toEqual([18, 7]);
  });

  it('thu nợ gộp: chia vào đơn giao trước trước, rồi tới đơn chưa giao', async () => {
    const open = openOrdersForCustomer(await getOrderViews(), s.customerId);
    expect(open.map((v) => v.order.id)).toEqual([a, b, c]);
    const plan = planBulkPayment(open, 400000);
    expect(plan.allocations.map((x) => x.amount)).toEqual([300000, 100000, 0]);
    expect(plan.leftover).toBe(0);
    expect(planBulkPayment(open, 700000).leftover).toBe(150000);
  });

  it('ghi thu nợ gộp (có sửa tay), đơn đủ tiền tự Hoàn tất', async () => {
    await applyBulkPayment(s.customerId, [
      { orderId: a, amount: 300000 },
      { orderId: b, amount: 0 },
      { orderId: c, amount: 50000 },
    ], { method: 'transfer', date: '2026-12-08' });
    expect((await db.orders.get(a)).status).toBe('completed');
    expect((await getOrderView(c)).totals.remaining).toBe(50000);
    expect(await db.payments.where('orderId').equals(b).count()).toBe(1);
  });

  it('không cho ghi quá số nợ của một đơn — và không ghi dở dang', async () => {
    await expect(
      applyBulkPayment(s.customerId, [{ orderId: a, amount: 300000 }, { orderId: b, amount: 999999 }]),
    ).rejects.toThrow(/chỉ còn nợ/);
    expect(await db.payments.where('orderId').equals(a).count()).toBe(0);
  });
});
