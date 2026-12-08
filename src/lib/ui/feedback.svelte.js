// Thông báo nhanh (toast) và hộp thoại xác nhận dùng chung.

export const toasts = $state({ list: [] });
let seq = 0;

export function toast(message, { type = 'ok', ms = 2600 } = {}) {
  const id = ++seq;
  // chỉ giữ tối đa 2 thông báo để không che màn hình
  toasts.list = [...toasts.list.slice(-1), { id, message, type }];
  setTimeout(() => {
    toasts.list = toasts.list.filter((t) => t.id !== id);
  }, ms);
}

export function toastError(e) {
  toast(e?.message || String(e), { type: 'error', ms: 4500 });
}

export const dialog = $state({ open: false, title: '', message: '', confirmText: 'Đồng ý', cancelText: 'Huỷ', danger: false, resolve: null });

export function confirmDialog({ title, message = '', confirmText = 'Đồng ý', cancelText = 'Huỷ', danger = false }) {
  return new Promise((resolve) => {
    Object.assign(dialog, { open: true, title, message, confirmText, cancelText, danger, resolve });
  });
}

export function closeDialog(result) {
  const r = dialog.resolve;
  dialog.open = false;
  dialog.resolve = null;
  r?.(result);
}
