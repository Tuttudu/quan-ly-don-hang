// Cấu trúc IndexedDB theo từng phiên bản.
// schemaVersion của dữ liệu = số version của Dexie.
// Khi đổi cấu trúc: thêm một phần tử vào STORES, và (nếu cần biến đổi dữ liệu)
// thêm hàm vào MIGRATIONS trong migrations.js với cùng số version.

export const STORES = {
  1: {
    meta: 'key',
    products: '++id, name, hidden, lastSoldAt',
    customers: '++id, name, phone',
    orders: '++id, type, status, customerId, orderDate, deliveredAt',
    orderItems: '++id, orderId, productId, shipmentItemId',
    lotAllocations: '++id, orderItemId, lotId',
    stockLots: '++id, productId, [productId+receivedDate], status, sourceOrderId, sourceShipmentId',
    stockAdjustments: '++id, productId, lotId, date',
    payments: '++id, orderId, customerId, date',
    shipments: '++id, &code, status, sentDate',
    shipmentItems: '++id, shipmentId, productId, orderItemId',
  },
  // v2: dòng đơn có nguồn Lấy từ kho / Mua hộ, giá vốn tạm tính + nguồn giá vốn (không đổi chỉ mục).
  2: {
    meta: 'key',
    products: '++id, name, hidden, lastSoldAt',
    customers: '++id, name, phone',
    orders: '++id, type, status, customerId, orderDate, deliveredAt',
    orderItems: '++id, orderId, productId, shipmentItemId',
    lotAllocations: '++id, orderItemId, lotId',
    stockLots: '++id, productId, [productId+receivedDate], status, sourceOrderId, sourceShipmentId',
    stockAdjustments: '++id, productId, lotId, date',
    payments: '++id, orderId, customerId, date',
    shipments: '++id, &code, status, sentDate',
    shipmentItems: '++id, shipmentId, productId, orderItemId',
  },
};

export const SCHEMA_VERSION = Math.max(...Object.keys(STORES).map(Number));

// Danh sách bảng của phiên bản hiện tại (dùng cho sao lưu/khôi phục).
export const TABLES = Object.keys(STORES[SCHEMA_VERSION]);
