import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../src/lib/db/db.js';
import { TABLES, SCHEMA_VERSION } from '../src/lib/db/schema.js';
import {
  exportBackup, serializeBackup, parseBackup, restoreBackup, undoLastRestore, backupFileName, backupStatus, markBackupDone,
} from '../src/lib/domain/backup.js';
import { createOrder, setOrdersStatus, addPayment, cancelOrder } from '../src/lib/domain/orders.js';
import { adjustStock } from '../src/lib/domain/stock.js';
import { saveSettings, getSettings } from '../src/lib/domain/settings.js';
import { saveCustomer } from '../src/lib/domain/catalog.js';
import { resetDb, seedBasic } from './helpers.js';

async function snapshot() {
  const out = {};
  for (const t of TABLES) out[t] = await db.table(t).toArray();
  return out;
}

async function seedRich() {
  const s = await seedBasic();
  await saveSettings({ depositPerItem: 150000, defaultExchangeRate: 26000, spx: { allowTry: 'Y' } });
  const o1 = await createOrder({
    customerId: s.customerId, orderDate: '2026-11-02', note: 'Giao giờ hành chính — "gấp"',
    discount: 10000, shippingFee: 25000, shippingPaidBy: 'me',
    items: [{ productId: s.omega, qty: 2, unitPrice: 350000, fromStockQty: 2 }],
    payment: { amount: 200000, kind: 'deposit' },
  });
  await setOrdersStatus([o1], 'sent');
  await addPayment({ orderId: o1, amount: 100000, kind: 'cod', note: 'COD đợt 1' });
  const c2 = await saveCustomer({ name: 'Đỗ Thị Ánh 🌸', phone: '+84 912 000 111', street: 'Hẻm 12/3' });
  const o2 = await createOrder({ customerId: c2, items: [{ productId: s.vitD, qty: 1, unitPrice: 300000 }], payment: { amount: 50000, kind: 'deposit' } });
  await cancelOrder(o2, { refundAmount: 30000 });
  await adjustStock(s.vitD, { delta: 3, reason: 'Kiểm kê', unitCost: 200000 });
  return { ...s, productId: s.omega };
}

describe('sao lưu → khôi phục', () => {
  beforeEach(resetDb);

  it('xuất rồi khôi phục: dữ liệu giống hệt từng bảng, từng bản ghi', async () => {
    await seedRich();
    const before = await snapshot();
    const text = serializeBackup(await exportBackup(new Date('2026-12-08T03:00:00Z')));

    await resetDb(); // mất sạch dữ liệu
    expect(await db.orders.count()).toBe(0);

    const { backup, summary } = parseBackup(text);
    expect(summary).toMatchObject({ orders: 2, customers: 3, products: 2, schemaVersion: SCHEMA_VERSION, exportedDate: '08/12/2026' });
    await restoreBackup(backup);

    const after = await snapshot();
    for (const t of TABLES) {
      if (t === 'meta') continue;
      expect(after[t], `bảng ${t}`).toEqual(before[t]);
    }
    expect((await getSettings()).depositPerItem).toBe(150000);
    expect((await getSettings()).spx.allowView).toBe('Y');
  });

  it('sau khôi phục vẫn tạo đơn mới bình thường (id tự tăng không trùng)', async () => {
    const s = await seedRich();
    const text = serializeBackup(await exportBackup());
    await resetDb();
    await restoreBackup(parseBackup(text).backup);
    const id = await createOrder({ customerId: s.customerId, items: [{ productId: s.productId, qty: 1, unitPrice: 1 }] });
    expect(id).toBeGreaterThan(2);
  });

  it('khôi phục ghi đè (không trộn) dữ liệu đang có, và hoàn tác được', async () => {
    await seedRich();
    const text = serializeBackup(await exportBackup());
    await resetDb();
    await saveCustomer({ name: 'Khách mới chưa sao lưu' });
    await restoreBackup(parseBackup(text).backup);
    expect(await db.customers.count()).toBe(3);
    expect(await db.customers.filter((c) => c.name === 'Khách mới chưa sao lưu').count()).toBe(0);

    await undoLastRestore();
    expect(await db.customers.count()).toBe(1);
    expect((await db.customers.toArray())[0].name).toBe('Khách mới chưa sao lưu');
  });

  it('khôi phục được cả khi dữ liệu bị bọc Proxy (như state của Svelte)', async () => {
    await seedRich();
    const text = serializeBackup(await exportBackup());
    await resetDb();
    const deepProxy = (o) => (o && typeof o === 'object' ? new Proxy(Array.isArray(o) ? o.map(deepProxy) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deepProxy(v)])), {}) : o);
    await restoreBackup(deepProxy(parseBackup(text).backup));
    expect(await db.orders.count()).toBe(2);
  });

  it('từ chối file sai', () => {
    expect(() => parseBackup('không phải json')).toThrow(/JSON/);
    expect(() => parseBackup('{"foo":1}')).toThrow(/không phải bản sao lưu/);
    expect(() => parseBackup(JSON.stringify({ app: 'quan-ly-don-hang', schemaVersion: 2, data: {} }))).toThrow(/phiên bản app cũ/);
    expect(() => parseBackup(JSON.stringify({ app: 'quan-ly-don-hang', dataModel: 2, schemaVersion: SCHEMA_VERSION + 1, data: {} }))).toThrow(/mới hơn/);
    expect(() => parseBackup(JSON.stringify({ app: 'quan-ly-don-hang', dataModel: 2, schemaVersion: 1, data: { orders: 5 } }))).toThrow(/hỏng/);
  });

  it('tên file', () => {
    expect(backupFileName(new Date(2026, 11, 8))).toBe('donhang-backup-2026-12-08.json');
  });

  it('nhắc sao lưu khi quá 7 ngày', async () => {
    expect((await backupStatus(7, '2026-12-08')).overdue).toBe(false); // chưa có dữ liệu
    await seedBasic();
    expect((await backupStatus(7, '2026-12-08')).overdue).toBe(true); // có dữ liệu, chưa sao lưu
    await markBackupDone(new Date(2026, 11, 1, 10).getTime());
    expect((await backupStatus(7, '2026-12-08')).overdue).toBe(false); // đúng 7 ngày
    expect((await backupStatus(7, '2026-12-09')).overdue).toBe(true);
  });
});
