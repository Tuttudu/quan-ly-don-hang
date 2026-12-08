// Nạp file mẫu SPX (được đóng gói cùng app và lưu sẵn để dùng offline).
import templateUrl from '../../../templates/spx-import-template.xlsx?url';

let cache = null;

export function loadSpxTemplate() {
  if (!cache) {
    cache = fetch(templateUrl)
      .then((r) => {
        if (!r.ok) throw new Error('Không tải được file mẫu SPX.');
        return r.arrayBuffer();
      })
      .then((b) => new Uint8Array(b))
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  return cache;
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
