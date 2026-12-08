// Mã nội bộ (tiếng Anh) → nhãn hiển thị (tiếng Việt).

export const ORDER_TYPE = { stock: 'Hàng sẵn', proxy: 'Mua hộ' };

export const ORDER_STATUS = {
  new: 'Mới',
  deposited: 'Đã cọc',
  purchased: 'Đã đặt mua',
  shipping: 'Đang về',
  arrived: 'Đã về',
  delivered: 'Đã giao',
  completed: 'Hoàn tất',
  cancelled: 'Đã huỷ',
};

// Luồng trạng thái theo loại đơn
export const STATUS_FLOW = {
  stock: ['new', 'delivered', 'completed'],
  proxy: ['new', 'deposited', 'purchased', 'shipping', 'arrived', 'delivered', 'completed'],
};

export const ITEM_SOURCE = { stock: 'Lấy từ kho', proxy: 'Mua hộ' };

// Đơn mua hộ chưa đặt mua (cần nhắn bạn bên Mỹ mua)
export const PROXY_TO_BUY_STATUSES = ['new', 'deposited'];

export const PAYMENT_KIND = { deposit: 'Cọc', payment: 'Thanh toán', refund: 'Hoàn tiền' };
export const PAYMENT_METHOD = { transfer: 'Chuyển khoản', cash: 'Tiền mặt', cod: 'COD' };

export const LOT_SOURCE = { manual: 'Nhập tay', shipment: 'Mua thêm từ chuyến', return: 'Hàng hoàn từ đơn' };
export const LOT_STATUS = { available: 'Có sẵn', incoming: 'Đang về' };

export const SHIPPING_PAID_BY = { customer: 'Khách trả', me: 'Mình chịu' };

export function lotSourceLabel(lot) {
  if (lot.sourceType === 'return' && lot.sourceOrderId) return `Hàng hoàn từ đơn #${lot.sourceOrderId}`;
  if (lot.sourceType === 'shipment' && lot.sourceShipmentCode) return `Mua thêm từ chuyến ${lot.sourceShipmentCode}`;
  return LOT_SOURCE[lot.sourceType] || 'Nhập tay';
}
