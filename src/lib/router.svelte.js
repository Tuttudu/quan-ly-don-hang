// Router theo hash (#/orders/12) — chạy offline không bao giờ bị 404.

function parse() {
  const raw = location.hash.replace(/^#/, '') || '/orders';
  const [path, qs = ''] = raw.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(qs)) };
}

export const route = $state(parse());

function sync() {
  const r = parse();
  route.path = r.path;
  route.query = r.query;
}

window.addEventListener('popstate', sync);
window.addEventListener('hashchange', sync);

const depth = () => history.state?.depth ?? 0;

export function navigate(path, { replace = false } = {}) {
  const url = '#' + path;
  if (replace) history.replaceState({ depth: depth() }, '', url);
  else history.pushState({ depth: depth() + 1 }, '', url);
  sync();
  window.scrollTo(0, 0);
}

/** Quay lại trang trước trong app; nếu mở thẳng link (không có trang trước) thì về trang dự phòng. */
export function goBack(fallback = '/orders') {
  if (depth() > 0) history.back();
  else navigate(fallback, { replace: true });
}

/** So khớp mẫu "/orders/:id" → { id: '12' } hoặc null */
export function match(pattern, path) {
  const p = pattern.split('/');
  const a = path.split('/');
  if (p.length !== a.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}
