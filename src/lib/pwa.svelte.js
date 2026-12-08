// Trạng thái PWA: đã cài lên MH chính chưa, lưu trữ bền vững, có bản cập nhật.
import { registerSW } from 'virtual:pwa-register';

export const pwa = $state({
  standalone: false,
  isIOS: false,
  persisted: null, // true/false/null (chưa biết)
  needRefresh: false,
  offlineReady: false,
});

let updateSW = null;

export function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

export async function setupPwa() {
  pwa.standalone = isStandalone();
  const ua = navigator.userAgent || '';
  pwa.isIOS = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);

  // Xin trình duyệt giữ dữ liệu lâu dài (không tự xoá khi máy thiếu dung lượng).
  try {
    if (navigator.storage?.persist) {
      pwa.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    }
  } catch {
    pwa.persisted = null;
  }

  if ('serviceWorker' in navigator) {
    updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        pwa.needRefresh = true;
      },
      onOfflineReady() {
        pwa.offlineReady = true;
      },
    });
  }
}

export function applyUpdate() {
  if (updateSW) updateSW(true);
  else location.reload();
}
