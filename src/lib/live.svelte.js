// Đọc dữ liệu Dexie và tự cập nhật khi dữ liệu đổi (liveQuery).
import { liveQuery } from 'dexie';

export function useLive(querier, initial = undefined) {
  const state = $state({ value: initial, loaded: false, error: null });
  $effect(() => {
    const sub = liveQuery(querier).subscribe({
      next: (v) => {
        state.value = v;
        state.loaded = true;
      },
      error: (e) => {
        console.error(e);
        state.error = e;
      },
    });
    return () => sub.unsubscribe();
  });
  return state;
}
