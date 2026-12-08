// Các hàm migrate THUẦN: nhận object { tênBảng: [bản ghi...] } của phiên bản (v-1),
// trả về dữ liệu cho phiên bản v. Dùng chung cho:
//   1) Dexie upgrade khi người dùng cập nhật app (dữ liệu đang có trên máy)
//   2) Khôi phục file sao lưu được xuất từ bản app cũ hơn
//
// Ví dụ khi có version 2:
//   2: (data) => ({ ...data, products: data.products.map(p => ({ ...p, barcode: '' })) }),
export const MIGRATIONS = {};

export function applyMigrations(data, fromVersion, toVersion) {
  let out = data;
  for (let v = fromVersion + 1; v <= toVersion; v++) {
    const fn = MIGRATIONS[v];
    if (fn) out = fn(out);
  }
  return out;
}
