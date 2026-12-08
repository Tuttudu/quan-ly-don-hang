<script>
  import Icon from './Icon.svelte';
  import { route, navigate } from '../router.svelte.js';
  const tabs = [
    { path: '/orders', label: 'Đơn hàng', icon: 'orders' },
    { path: '/gom', label: 'Gom đơn', icon: 'cart' },
    { path: '/spx', label: 'Gửi SPX', icon: 'ship' },
    { path: '/inventory', label: 'Kho', icon: 'box' },
    { path: '/more', label: 'Thêm', icon: 'more' },
  ];
  const moreRoots = ['/more', '/customers', '/products', '/batches', '/reports', '/backup', '/settings'];
  function active(t) {
    if (t.path === '/more') return moreRoots.some((p) => route.path.startsWith(p));
    return route.path.startsWith(t.path);
  }
</script>

<nav class="bottom-nav" aria-label="Điều hướng chính">
  {#each tabs as t (t.path)}
    <button class:on={active(t)} onclick={() => navigate(t.path, { replace: true })} aria-current={active(t) ? 'page' : undefined}>
      <Icon name={t.icon} size={24} />
      <span>{t.label}</span>
    </button>
  {/each}
</nav>

<style>
  .bottom-nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 40;
    display: flex;
    justify-content: center;
    background: var(--surface);
    border-top: 1px solid var(--line);
    padding: 0 var(--safe-right) var(--safe-bottom) var(--safe-left);
  }
  button {
    flex: 1;
    max-width: 136px;
    height: var(--nav-h);
    border: 0;
    background: transparent;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    white-space: nowrap;
    min-width: 0;
  }
  button.on {
    color: var(--primary);
  }
</style>
