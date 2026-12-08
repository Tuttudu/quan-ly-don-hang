<script>
  import Page from '../../lib/ui/Page.svelte';
  import SearchBox from '../../lib/ui/SearchBox.svelte';
  import StatusChip from '../../lib/ui/StatusChip.svelte';
  import MainBanners from '../../lib/ui/MainBanners.svelte';
  import Sheet from '../../lib/ui/Sheet.svelte';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews, orderCode, statusMoves, setOrdersStatus } from '../../lib/domain/orders.js';
  import { formatVnd, formatDate, matchesSearch } from '../../lib/domain/format.js';
  import { ORDER_STATUS, STATUS_FLOW } from '../../lib/domain/labels.js';
  import { toast, toastError } from '../../lib/ui/feedback.svelte.js';
  import { navigate } from '../../lib/router.svelte.js';

  const KEY = 'orderFilter';
  let q = $state(sessionStorage.getItem(KEY + 'Q') || '');
  let filter = $state(sessionStorage.getItem(KEY) || 'active');
  $effect(() => {
    sessionStorage.setItem(KEY, filter);
    sessionStorage.setItem(KEY + 'Q', q);
  });

  const FILTERS = {
    active: 'Đang xử lý',
    noDeposit: 'Chưa cọc',
    new: 'Mới',
    purchased: 'Đã đặt mua',
    ready: 'Đã có hàng',
    sent: 'Đã gửi SPX',
    completed: 'Hoàn tất',
    cancelled: 'Đã huỷ',
    all: 'Tất cả',
  };

  const views = useLive(getOrderViews, []);

  function passFilter(v) {
    const s = v.order.status;
    switch (filter) {
      case 'active': return s !== 'completed' && s !== 'cancelled';
      case 'noDeposit': return s === 'new' && v.totals.paid <= 0;
      case 'all': return true;
      default: return s === filter;
    }
  }

  const shown = $derived(
    views.value.filter((v) => {
      if (!passFilter(v)) return false;
      const idq = q.trim().replace(/^#/, '').toUpperCase();
      if (idq && (orderCode(v.order.id) === idq || String(v.order.id) === idq)) return true;
      return matchesSearch([v.customer?.name, v.customer?.phone, v.order.ship?.phone, ...v.items.map((i) => i.productName), v.order.note, v.order.trackingCode], q);
    }),
  );

  const counts = $derived.by(() => {
    const c = {};
    for (const s of STATUS_FLOW) c[s] = views.value.filter((v) => v.order.status === s).length;
    return c;
  });

  function summary(v) {
    return v.items.map((i) => `${i.productName} ×${i.qty}`).join(', ');
  }

  // ---- Chọn nhiều đơn → đổi trạng thái ----
  let selecting = $state(false);
  let picked = $state({});
  let statusOpen = $state(false);
  const pickedViews = $derived(shown.filter((v) => picked[v.order.id]));

  const targets = $derived.by(() => {
    const m = new Map();
    for (const v of pickedViews) {
      const { next, prev } = statusMoves(v.order.status);
      for (const [t, dir] of [[next, 'next'], [prev, 'prev']]) {
        if (!t) continue;
        const k = `${dir}:${t}`;
        if (!m.has(k)) m.set(k, { target: t, dir, ids: [] });
        m.get(k).ids.push(v.order.id);
      }
    }
    return [...m.values()].sort((a, b) => (a.dir === b.dir ? STATUS_FLOW.indexOf(a.target) - STATUS_FLOW.indexOf(b.target) : a.dir === 'next' ? -1 : 1));
  });

  function toggleSelect() {
    selecting = !selecting;
    picked = {};
  }

  async function applyStatus(t) {
    try {
      const r = await setOrdersStatus(t.ids, t.target);
      statusOpen = false;
      selecting = false;
      picked = {};
      toast(`Đã chuyển ${r.changed} đơn sang "${ORDER_STATUS[t.target]}"`);
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title="Đơn hàng">
  {#snippet actions()}
    <button class="header-btn" onclick={toggleSelect}>{selecting ? 'Xong' : 'Chọn'}</button>
  {/snippet}
  <MainBanners />
  <SearchBox bind:value={q} placeholder="Tên khách, SĐT, sản phẩm, mã đơn DH…" />
  <div class="filters">
    {#each Object.entries(FILTERS) as [k, label] (k)}
      <button class:on={filter === k} onclick={() => (filter = k)}>{label}{counts[k] ? ` ${counts[k]}` : ''}</button>
    {/each}
  </div>

  {#if selecting && shown.length}
    <div class="hstack small" style="margin:-2px 2px 8px">
      <button class="btn ghost small" onclick={() => (picked = Object.fromEntries(shown.map((v) => [v.order.id, true])))}>Chọn tất cả ({shown.length})</button>
      {#if pickedViews.length}<button class="btn ghost small" onclick={() => (picked = {})}>Bỏ chọn</button>{/if}
    </div>
  {/if}

  {#if shown.length}
    <div class="list">
      {#each shown as v (v.order.id)}
        {#snippet body()}
          <div class="row-main">
            <div class="hstack">
              <span class="row-title">{v.customer?.name || '(không rõ khách)'}</span>
              <span class="muted small">{orderCode(v.order.id)}</span>
            </div>
            <div class="row-sub">{summary(v)}</div>
            <div class="row-sub">{formatDate(v.order.orderDate)}{v.order.deferred && v.order.status === 'new' ? ' · để lại từ đợt trước' : ''}</div>
          </div>
          <div class="row-end">
            <div class="num" style="font-weight:650">{formatVnd(v.order.status === 'cancelled' ? v.totals.subtotal : v.totals.total)}</div>
            <div style="margin:3px 0"><StatusChip status={v.order.status} reason={v.order.cancelReason} /></div>
            {#if v.order.status === 'new' && v.totals.paid <= 0}
              <div class="small danger-text">Chưa cọc</div>
            {:else if v.order.status !== 'cancelled' && v.order.status !== 'completed' && v.totals.cod > 0}
              <div class="small muted num">COD {formatVnd(v.totals.cod)}</div>
            {/if}
          </div>
        {/snippet}
        {#if selecting}
          <label class="row pick-row">
            <input type="checkbox" bind:checked={picked[v.order.id]} />
            {@render body()}
          </label>
        {:else}
          <a class="row order-row" href="#/orders/{v.order.id}" onclick={(e) => { e.preventDefault(); navigate(`/orders/${v.order.id}`); }}>
            {@render body()}
          </a>
        {/if}
      {/each}
    </div>
    <p class="muted small" style="text-align:center">{shown.length} đơn</p>
    {#if selecting}<div class="pad-bottom"></div>{/if}
  {:else if views.loaded}
    <div class="empty">
      <div class="big">🧾</div>
      {#if views.value.length === 0}
        <p>Chưa có đơn hàng nào.</p>
        <p class="small">Bắt đầu bằng cách thêm <a href="#/products/new">sản phẩm</a>, rồi bấm <b>+</b> để lên đơn.</p>
      {:else}
        <p>Không có đơn phù hợp bộ lọc.</p>
      {/if}
    </div>
  {/if}

  {#if !selecting}
    <button class="fab" aria-label="Lên đơn mới" onclick={() => navigate('/orders/new')}>+</button>
  {/if}
</Page>

{#if selecting}
  <div class="select-bar">
    <div class="inner">
      <span class="small muted" style="flex:none">{pickedViews.length} đơn</span>
      <button class="btn primary" disabled={!targets.length} onclick={() => (statusOpen = true)}>Đổi trạng thái…</button>
    </div>
  </div>
{/if}

<Sheet bind:open={statusOpen} title="Đổi trạng thái {pickedViews.length} đơn">
  <p class="muted" style="margin-top:0">Mỗi đơn chỉ tiến hoặc lùi một bước.</p>
  <div style="display:flex;flex-direction:column;gap:8px">
    {#each targets as t (t.dir + t.target)}
      <button class="btn block" class:primary={t.dir === 'next'} onclick={() => applyStatus(t)}>
        {t.dir === 'next' ? 'Chuyển sang' : 'Lùi về'} "{ORDER_STATUS[t.target]}" · {t.ids.length} đơn
      </button>
    {/each}
  </div>
  {#if targets.some((t) => t.target === 'completed')}
    <p class="small muted">Chuyển Hoàn tất ở đây không ghi tiền COD — muốn ghi COD hãy dùng Gửi SPX → Đối soát COD.</p>
  {/if}
</Sheet>

<style>
  .order-row {
    align-items: flex-start;
  }
</style>
