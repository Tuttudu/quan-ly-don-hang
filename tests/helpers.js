import { db } from '../src/lib/db/db.js';
import { saveProduct, saveCustomer } from '../src/lib/domain/catalog.js';
import { addManualLot } from '../src/lib/domain/inventory.js';

export async function resetDb() {
  db.close();
  await db.delete();
  await db.open();
}

/** Dữ liệu mẫu: 1 khách, 1 sản phẩm, 2 lô (cũ: 3 cái giá 100k, mới: 5 cái giá 120k). */
export async function seedBasic() {
  const customerId = await saveCustomer({ name: 'Chị Lan', phone: '0901 234 567' });
  const productId = await saveProduct({ name: 'Omega 3', spec: 'lọ 120 viên', defaultPrice: 350000 });
  const oldLot = await addManualLot({ productId, qty: 3, unitCost: 100000, receivedDate: '2026-10-01' });
  const newLot = await addManualLot({ productId, qty: 5, unitCost: 120000, receivedDate: '2026-11-01' });
  return { customerId, productId, oldLot, newLot };
}
