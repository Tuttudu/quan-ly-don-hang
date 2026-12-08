// Cấu trúc IndexedDB theo từng phiên bản (SPEC-v2).
// schemaVersion của dữ liệu = số version của Dexie.
// Khi đổi cấu trúc: thêm một phần tử vào STORES, và (nếu cần biến đổi dữ liệu)
// thêm hàm vào MIGRATIONS trong migrations.js với cùng số version.

export const STORES = {
  1: {
    meta: 'key',
    products: '++id, name, hidden',
    customers: '++id, name, phone',
    orders: '++id, status, customerId, orderDate, batchId',
    orderItems: '++id, orderId, productId',
    payments: '++id, orderId, date',
    batches: '++id, sentDate, status',
    batchItems: '++id, batchId, productId',
    stockMoves: '++id, productId, date, orderId, batchId',
  },
};

export const SCHEMA_VERSION = Math.max(...Object.keys(STORES).map(Number));

// Danh sách bảng của phiên bản hiện tại (dùng cho sao lưu/khôi phục).
export const TABLES = Object.keys(STORES[SCHEMA_VERSION]);
