import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/lib/db/db.js';
import {
  createOrder, updateOrder, getOrderView, computeOrder, defaultDeposit, setOrdersStatus, addPayment, recordCod, cancelOrder, confirmMessage, orderCode,
} from '../src/lib/domain/orders.js';
import { resetDb, seedBasic } from './helpers.js';

const stockOf = async (id) => (await db.products.get(id)).stockQty;

describe('tính tiền', () => {
  it('cọc mặc định = mức cọc × tổng số sản phẩm', () => {
    expect(defaultDeposit([{ qty: 2 }, { qty: 3 }], 100000)).toBe(500000);
    expect(defaultDeposit([], 100000)).toBe(0);
  });

  it('COD = tổng (gồm ship khách trả) − đã trả', () => {
    const t = computeOrder(
      { status: 'new', discount: 20000, shippingFee: 30000, shippingPaidBy: 'customer' },
      [{ productId: 1, qty: 2, unitPrice: 350000, fromStockQty: 0, receivedQty: 0 }],
      [{ kind: 'deposit', amount: 200000 }],
    );
    expect(t.total).toBe(700000 - 20000 + 30000);
    expect(t.paid).toBe(200000);
    expect(t.cod).toBe(510000);
  });

  it('ship mình trả: không cộng vào tổng, trừ vào lời', () => {
    const t = computeOrder(
      { status: 'ready', discount: 0, shippingFee: 30000, shippingPaidBy: 'me' },
      [{ productId: 1, qty: 1, unitPrice: 350000, fromStockQty: 1, stockCostTotal: 250000, receivedQty: 0 }],
      [],
    );
    expect(t.total).toBe(350000);
    expect(t.cod).toBe(350000);
    expect(t.profit).toBe(350000 - 250000 - 30000);
    expect(t.costKnown).toBe(true);
  });

  it('chưa có giá vốn → tạm tính theo giá USD × tỷ giá, hoặc báo thiếu', () => {
    const items = [{ productId: 1, qty: 2, unitPrice: 350000, fromStockQty: 0, receivedQty: 0 }];
    const order = { status: 'new', discount: 0, shippingFee: 0 };
    expect(computeOrder(order, items, []).costKnown).toBe(false);
    const t = computeOrder(order, items, [], { estimateUnitCost: () => 255000 });
    expect(t.costIsEstimate).toBe(true);
    expect(t.profit).toBe(700000 - 510000);
  });
});

describe('lên đơn', () => {
  beforeEach(resetDb);

  it('đơn mua: trạng thái Mới, ghi cọc, sao chép địa chỉ giao từ khách', async () => {
    const s = await seedBasic();
    const id = await createOrder({
      customerId: s.customerId,
      items: [{ productId: s.vitD, qty: 2, unitPrice: 250000 }],
      shippingFee: 30000,
      payment: { amount: 200000, kind: 'deposit' },
    });
    const v = await getOrderView(id);
    expect(v.order.status).toBe('new');
    expect(v.order.ship).toMatchObject({ name: 'Chị Lan', phone: '0901234567', ward: 'Phường Sài Gòn', province: 'Thành phố Hồ Chí Minh' });
    expect(v.totals.cod).toBe(500000 + 30000 - 200000);
    expect(orderCode(id)).toBe('DH0001');
    expect(confirmMessage(v)).toContain('COD còn lại: 330.000 ₫');
  });

  it('lấy đủ từ kho dư → trừ kho, vào thẳng "Đã có hàng", giá vốn = giá vốn gần nhất', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 2, unitPrice: 350000, fromStockQty: 2 }] });
    const v = await getOrderView(id);
    expect(v.order.status).toBe('ready');
    expect(await stockOf(s.omega)).toBe(0);
    expect(v.items[0].stockCostTotal).toBe(600000);
    expect(v.totals.profit).toBe(700000 - 600000);
  });

  it('lấy một phần từ kho dư → vẫn Mới; không lấy quá số tồn', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 3, unitPrice: 350000, fromStockQty: 2 }] });
    expect((await getOrderView(id)).order.status).toBe('new');
    await expect(createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 1, unitPrice: 1, fromStockQty: 1 }] })).rejects.toThrow(/Kho dư chỉ còn 0/);
  });

  it('sửa sản phẩm của đơn: trả kho cũ rồi lấy lại', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 2, unitPrice: 350000, fromStockQty: 2 }] });
    await updateOrder(id, { items: [{ productId: s.omega, qty: 3, unitPrice: 350000, fromStockQty: 1 }] });
    expect(await stockOf(s.omega)).toBe(1);
    expect((await getOrderView(id)).order.status).toBe('new');
  });
});

describe('trạng thái & tiền', () => {
  beforeEach(resetDb);

  it('đổi trạng thái hàng loạt: chỉ tiến/lùi một bước', async () => {
    const s = await seedBasic();
    const a = await createOrder({ customerId: s.customerId, items: [{ productId: s.vitD, qty: 1, unitPrice: 250000 }] });
    const b = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 1, unitPrice: 350000, fromStockQty: 1 }] });
    const r = await setOrdersStatus([a, b], 'sent');
    expect(r.changed).toBe(1); // b: ready → sent
    expect(r.skipped.map((x) => x.id)).toEqual([a]);
    await setOrdersStatus([b], 'ready');
    expect((await db.orders.get(b)).status).toBe('ready');
  });

  it('đối soát COD: ghi đúng số còn lại rồi Hoàn tất', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 1, unitPrice: 350000, fromStockQty: 1 }], shippingFee: 30000, payment: { amount: 100000, kind: 'deposit' } });
    await setOrdersStatus([id], 'sent');
    expect(await recordCod([id], { date: '2026-12-10' })).toBe(1);
    const v = await getOrderView(id);
    expect(v.order.status).toBe('completed');
    expect(v.payments.find((p) => p.kind === 'cod').amount).toBe(280000);
    expect(v.totals.cod).toBe(0);
  });

  it('ghi COD tay đủ tiền cho đơn đã gửi → tự Hoàn tất', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 1, unitPrice: 350000, fromStockQty: 1 }] });
    await setOrdersStatus([id], 'sent');
    await addPayment({ orderId: id, amount: 350000, kind: 'cod' });
    expect((await db.orders.get(id)).status).toBe('completed');
  });
});

describe('huỷ đơn / hàng hoàn', () => {
  beforeEach(resetDb);

  it('huỷ đơn Mới: hoàn cọc, hàng lấy từ kho dư trả về kho', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 3, unitPrice: 350000, fromStockQty: 2 }], payment: { amount: 300000, kind: 'deposit' } });
    expect(await stockOf(s.omega)).toBe(0);
    await cancelOrder(id, { refundAmount: 300000 });
    const v = await getOrderView(id);
    expect(v.order.status).toBe('cancelled');
    expect(v.totals.paid).toBe(0);
    expect(await stockOf(s.omega)).toBe(2);
  });

  it('huỷ đơn đã có hàng, giữ cọc làm phí: hàng về kho với giá vốn của đơn, lời = tiền giữ lại', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 2, unitPrice: 350000, fromStockQty: 2 }], payment: { amount: 200000, kind: 'deposit' } });
    await db.products.update(s.omega, { lastCost: 999 });
    await cancelOrder(id, { refundAmount: 50000 });
    const p = await db.products.get(s.omega);
    expect(p.stockQty).toBe(2);
    expect(p.lastCost).toBe(300000);
    expect((await getOrderView(id)).totals.profit).toBe(150000);
  });

  it('hàng hoàn: hàng về kho, ghi phí ship hoàn là chi phí', async () => {
    const s = await seedBasic();
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.omega, qty: 1, unitPrice: 350000, fromStockQty: 1 }], shippingFee: 30000, payment: { amount: 100000, kind: 'deposit' } });
    await setOrdersStatus([id], 'sent');
    await cancelOrder(id, { returned: true, returnShipFee: 20000, refundAmount: 0 });
    const v = await getOrderView(id);
    expect(v.order.cancelReason).toBe('returned');
    expect(await stockOf(s.omega)).toBe(2);
    expect(v.totals.profit).toBe(100000 - 30000 - 20000);
    await expect(cancelOrder(id)).rejects.toThrow(/đã huỷ/);
  });
});
