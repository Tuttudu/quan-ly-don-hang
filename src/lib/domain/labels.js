// Mã nội bộ (tiếng Anh) → nhãn hiển thị (tiếng Việt).

export const ORDER_STATUS = {
  new: 'Mới',
  purchased: 'Đã đặt mua',
  ready: 'Đã có hàng',
  sent: 'Đã gửi SPX',
  completed: 'Hoàn tất',
  cancelled: 'Đã huỷ',
};

// Luồng trạng thái chính (không gồm Đã huỷ)
export const STATUS_FLOW = ['new', 'purchased', 'ready', 'sent', 'completed'];

export const PAYMENT_KIND = { deposit: 'Cọc', payment: 'Thanh toán', cod: 'COD', refund: 'Hoàn tiền' };

export const SHIPPING_PAID_BY = { customer: 'Khách trả', me: 'Mình trả' };

export const CANCEL_REASON = { cancel: 'Huỷ đơn', returned: 'Hàng hoàn' };

export const STOCK_MOVE = {
  batch: 'Nhận dư từ đợt mua',
  order: 'Lấy cho đơn',
  release: 'Trả lại từ đơn (sửa đơn)',
  cancel: 'Đơn huỷ — hàng về kho',
  return: 'Hàng hoàn — về kho',
  adjust: 'Điều chỉnh tay',
};

export const BATCH_STATUS = { ordered: 'Đang chờ hàng', received: 'Đã nhận hàng' };

export const SHIP_SPLIT = { qty: 'Theo số lượng', weight: 'Theo cân nặng' };
