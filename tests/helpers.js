import 'fake-indexeddb/auto';
import { db } from '../src/lib/db/db.js';
import { saveProduct, saveCustomer } from '../src/lib/domain/catalog.js';
import { adjustStock } from '../src/lib/domain/stock.js';

export async function resetDb() {
  db.close();
  await db.delete();
  await db.open();
}

/** Dữ liệu mẫu: 2 khách, 2 sản phẩm (Omega có 2 cái kho dư giá vốn 300k). */
export async function seedBasic() {
  const customerId = await saveCustomer({ name: 'Chị Lan', phone: '0901 234 567', street: '12 Nguyễn Du', ward: 'Phường Sài Gòn', province: 'Thành phố Hồ Chí Minh' });
  const customer2 = await saveCustomer({ name: 'Anh Minh', phone: '+84 912 000 111', street: '5 Hàng Bông', ward: 'Phường Hoàn Kiếm', province: 'Thành phố Hà Nội' });
  const omega = await saveProduct({ name: 'Omega 3', spec: 'lọ 120 viên', defaultPrice: 350000, refPriceUsdCents: 1000, weightGrams: 300 });
  const vitD = await saveProduct({ name: 'Vitamin D3', spec: 'lọ 300 viên', defaultPrice: 250000, refPriceUsdCents: 800, weightGrams: 200 });
  await adjustStock(omega, { delta: 2, unitCost: 300000, reason: 'Tồn đầu', date: '2026-11-01' });
  return { customerId, customer2, omega, vitD };
}
