// Sản phẩm và khách hàng.
import { db } from '../db/db.js';
import { matchesSearch } from './format.js';
import { normalizePhone, fullAddress } from './address.js';

// ---------- Sản phẩm ----------

function cleanProduct(p) {
  const name = String(p.name ?? '').trim();
  if (!name) throw new Error('Vui lòng nhập tên sản phẩm.');
  return {
    name,
    brand: String(p.brand ?? '').trim(),
    spec: String(p.spec ?? '').trim(),
    defaultPrice: Math.max(0, Math.round(Number(p.defaultPrice) || 0)),
    refPriceUsdCents: Math.max(0, Math.round(Number(p.refPriceUsdCents) || 0)),
    weightGrams: Number(p.weightGrams) > 0 ? Math.round(Number(p.weightGrams)) : null,
    note: String(p.note ?? '').trim(),
    hidden: !!p.hidden,
  };
}

export async function saveProduct(p) {
  const data = cleanProduct(p);
  const now = Date.now();
  if (p.id) {
    await db.products.update(p.id, { ...data, updatedAt: now });
    return p.id;
  }
  return db.products.add({
    ...data,
    stockQty: 0, // số lượng tồn kho dư
    lastCost: null, // giá vốn gần nhất (VND/cái)
    lastStockInAt: null, // ngày nhập kho gần nhất
    saleCount: 0,
    lastSoldAt: 0,
    createdAt: now,
    updatedAt: now,
  });
}

export async function productUsage(productId) {
  const [items, batch, moves] = await Promise.all([
    db.orderItems.where('productId').equals(productId).count(),
    db.batchItems.where('productId').equals(productId).count(),
    db.stockMoves.where('productId').equals(productId).count(),
  ]);
  return items + batch + moves;
}

/** Xoá sản phẩm — chỉ khi chưa dùng ở đâu. Nếu đã dùng thì chỉ ẩn được. */
export async function deleteProduct(productId) {
  if (await productUsage(productId)) throw new Error('Sản phẩm đã có trong đơn hoặc kho, không thể xoá. Bạn có thể ẩn sản phẩm.');
  await db.products.delete(productId);
}

export function productLabel(p) {
  return [p.name ?? p.productName, p.spec ?? p.productSpec].filter(Boolean).join(' – ');
}

export function searchProducts(products, query) {
  return products.filter((p) => matchesSearch([p.name, p.brand, p.spec, p.note], query));
}

/** Sản phẩm đang hiện, sản phẩm hay bán lên đầu. */
export async function listProductsForPicker() {
  const all = await db.products.toArray();
  return all
    .filter((p) => !p.hidden)
    .sort((a, b) => (b.saleCount || 0) - (a.saleCount || 0) || (b.lastSoldAt || 0) - (a.lastSoldAt || 0) || a.name.localeCompare(b.name, 'vi'));
}

// ---------- Khách hàng ----------

function cleanCustomer(c) {
  const name = String(c.name ?? '').trim();
  if (!name) throw new Error('Vui lòng nhập tên khách.');
  return {
    name,
    phone: normalizePhone(c.phone),
    social: String(c.social ?? '').trim(),
    street: String(c.street ?? '').trim(), // số nhà, đường
    ward: String(c.ward ?? '').trim(), // phường/xã (tên đúng như SPX)
    province: String(c.province ?? '').trim(), // tỉnh/thành (tên đúng như SPX)
    note: String(c.note ?? '').trim(),
  };
}

export async function saveCustomer(c) {
  const data = cleanCustomer(c);
  if (data.ward && !data.province) throw new Error('Vui lòng chọn tỉnh/thành.');
  const now = Date.now();
  if (c.id) {
    await db.customers.update(c.id, { ...data, updatedAt: now });
    return c.id;
  }
  return db.customers.add({ ...data, createdAt: now, updatedAt: now });
}

export async function deleteCustomer(customerId) {
  const n = await db.orders.where('customerId').equals(customerId).count();
  if (n) throw new Error('Khách đã có đơn hàng, không thể xoá.');
  await db.customers.delete(customerId);
}

export function searchCustomers(customers, query) {
  return customers.filter((c) => matchesSearch([c.name, c.phone, c.social, fullAddress(c)], query));
}
