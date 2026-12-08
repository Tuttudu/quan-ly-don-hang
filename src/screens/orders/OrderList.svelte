<script>
  import Page from '../../lib/ui/Page.svelte';
  import SearchBox from '../../lib/ui/SearchBox.svelte';
  import StatusChip from '../../lib/ui/StatusChip.svelte';
  import MainBanners from '../../lib/ui/MainBanners.svelte';
  import Sheet from '../../lib/ui/Sheet.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews, markOrdersPurchased } from '../../lib/domain/orders.js';
  import { isAwaitingPurchase, aggregateToBuy, formatToBuyText } from '../../lib/domain/proxy.js';
  import { formatVnd, formatUsd, formatDate, matchesSearch } from '../../lib/domain/format.js';
  import { copyText } from '../../lib/ui/clipboard.js';
  import { toast, toastError } from '../../lib/ui/feedback.svelte.js';
  import { ORDER_TYPE } from '../../lib/domain/labels.js';
  import { navigate } from '../../lib/router.svelte.js';

  const KEY = 'orderFilter';
  let q = $state(sessionStorage.getItem(KEY + 'Q') || '');
  let filter = $state(sessionStorage.getItem(KEY) || 'active');
  let typeFilter = $state(sessionStorage.getItem(KEY + 'T') || 'all');
  $effect(() => {
    sessionStorage.setItem(KEY, filter);
    sessionStorage.setItem(KEY + 'Q', q);
    sessionStorage.setItem(KEY + 'T', typeFilter);
  });

  const FILTERS = {
    active: 'Đang xử lý',
    toBuy: 'Mua hộ chưa đặt mua',
    owing: 'Còn nợ',
    new: 'Mới',
    delivered: 'Đã giao',
    completed: 'Hoàn tất',
    cancelled: 'Đã huỷ',
    all: 'Tất cả',
  };

  const views = useLive(getOrderViews, []);
  const hasProxy = $derived(views.value.some((v) => v.order.type === 'proxy'));

  function passFilter(v) {
    const s = v.order.status;
    switch (filter) {
      case 'active': return s !== 'completed' && s !== 'cancelled';
      case 'toBuy': return isAwaitingPurchase(v.order);
      case 'owing': return s !== 'cancelled' && v.totals.remaining > 0;
      case 'all': return true;
      default: return s === filter;
    }
  }

  const shown = $derived(
    views.value.filter((v) => {
      if (typeFilter !== 'all' && v.order.type !== typeFilter) return false;
      if (!passFilter(v)) return false;
      const idq = q.trim().replace(/^#/, '');
      if (/^\d+$/.test(idq) && String(v.order.id) === idq) return true;
      return matchesSearch([v.customer?.name, v.customer?.phone, ...v.items.map((i) => i.productName), v.order.note], q);
    }),
  );

  function summary(v) {
    return v.items.map((i) => `${i.productName} ×${i.qty}${v.order.type === 'proxy' && i.source === 'stock' ? ' (kho)' : ''}`).join(', ');
  }

  // ---- Mua hộ chưa đặt mua: danh sách cần mua gộp theo sản phẩm ----
  const products = useLive(() => db.products.toArray(), []);
  const toBuy = $derived(filter === 'toBuy' ? aggregateToBuy(shown, products.value) : null);

  async function copyToBuy() {
    const ok = await copyText(formatToBuyText(toBuy));
    if (ok) toast('Đã copy danh sách cần mua');
    else toast('Không copy được — hãy thử lại', { type: 'error' });
  }

  let markOpen = $state(false);
  let picked = $state({});
  const pickedIds = $derived(shown.filter((v) => picked[v.order.id]).map((v) => v.order.id));

  function openMark() {
    picked = Object.fromEntries(shown.map((v) => [v.order.id, true]));
    markOpen = true;
  }

  async function confirmMark() {
    try {
      const n = await markOrdersPurchased(pickedIds);
      markOpen = false;
      toast(`Đã chuyển ${n} đơn sang "Đã đặt mua"`);
    } catch (e) {
      toastError(e);
    }
  }

  function proxySummary(v) {
    return v.items.filter((i) => i.source === 'proxy').map((i) => `${i.productName} ×${i.qty}`).join(', ');
  }
</script>

<Page title="Đơn hàng">
  <MainBanners />
  <SearchBox bind:value={q} placeholder="Tên khách, SĐT, sản phẩm, #mã đơn" />
  <div class="filters">
    {#each Object.entries(FILTERS) as [k, label] (k)}
      <button class:on={filter === k} onclick={() => (filter = k)}>{label}</button>
    {/each}
  </div>
  {#if hasProxy}
    <div class="filters">
      {#each Object.entries({ all: 'Mọi loại', ...ORDER_TYPE }) as [k, label] (k)}
        <button class:on={typeFilter === k} onclick={() => (typeFilter = k)}>{label}</button>
      {/each}
    </div>
  {/if}

  {#if toBuy && toBuy.rows.length}
    <div class="card">
      <div class="hstack"><b>Cần mua</b><span class="spacer"></span><span class="muted small">{toBuy.totalQty} món · {shown.length} đơn</span></div>
      <div class="divider"></div>
      {#each toBuy.rows as r (r.productId)}
        <div class="kv">
          <span>{r.name}{r.spec ? ` — ${r.spec}` : ''}</span>
          <span class="num"><b>{r.qty}</b> <span class="muted small">{r.missingPrice && !r.usdCents ? 'chưa có giá' : `~${formatUsd(r.usdCents)}`}</span></span>
        </div>
      {/each}
      <div class="kv total"><span>Tiền ước tính</span><span class="num">~{formatUsd(toBuy.totalUsdCents)}</span></div>
      {#if toBuy.missingPrice}<p class="small muted" style="margin:4px 0 0">Chưa gồm sản phẩm chưa có giá USD.</p>{/if}
      <div class="btn-row" style="margin-top:10px">
        <button class="btn primary" onclick={copyToBuy}><Icon name="copy" size={20} /> Copy danh sách</button>
        <button class="btn" onclick={openMark}>Đánh dấu đã đặt mua…</button>
      </div>
    </div>
  {/if}

  {#if shown.length}
    <div class="list">
      {#each shown as v (v.order.id)}
        <a class="row order-row" href="#/orders/{v.order.id}" onclick={(e) => { e.preventDefault(); navigate(`/orders/${v.order.id}`); }}>
          <div class="row-main">
            <div class="hstack">
              <span class="row-title">{v.customer?.name || '(không rõ khách)'}</span>
              <span class="muted small">#{v.order.id}</span>
            </div>
            <div class="row-sub">{summary(v)}</div>
            <div class="row-sub">{formatDate(v.order.orderDate)}{hasProxy ? ` · ${ORDER_TYPE[v.order.type]}` : ''}</div>
          </div>
          <div class="row-end">
            <div class="num" style="font-weight:650">{formatVnd(v.order.status === 'cancelled' ? v.totals.subtotal : v.totals.total)}</div>
            <div style="margin:3px 0"><StatusChip status={v.order.status} /></div>
            {#if v.totals.remaining > 0}
              <div class="small danger-text num">Còn {formatVnd(v.totals.remaining)}</div>
            {:else if v.totals.overpaid > 0}
              <div class="small accent-text num">Dư {formatVnd(v.totals.overpaid)}</div>
            {/if}
          </div>
        </a>
      {/each}
    </div>
    <p class="muted small" style="text-align:center">{shown.length} đơn</p>
  {:else if views.loaded}
    <div class="empty">
      <div class="big">🧾</div>
      {#if views.value.length === 0}
        <p>Chưa có đơn hàng nào.</p>
        <p class="small">Bắt đầu bằng cách thêm <a href="#/products/new">sản phẩm</a>, <a href="#/inventory/new-lot">nhập kho</a>, rồi bấm <b>+</b> để tạo đơn.</p>
      {:else}
        <p>Không có đơn phù hợp bộ lọc.</p>
      {/if}
    </div>
  {/if}

  <button class="fab" aria-label="Tạo đơn mới" onclick={() => navigate('/orders/new')}>+</button>
</Page>

<Sheet bind:open={markOpen} title="Đánh dấu đã đặt mua">
  <p class="muted" style="margin-top:0">Bỏ tích những đơn bạn bên Mỹ chưa mua được.</p>
  <div class="list">
    {#each shown as v (v.order.id)}
      <label class="row pick-row">
        <input type="checkbox" bind:checked={picked[v.order.id]} />
        <div class="row-main">
          <div class="hstack"><span class="row-title">{v.customer?.name || '(không rõ khách)'}</span><span class="muted small">#{v.order.id}</span></div>
          <div class="row-sub">{proxySummary(v)}</div>
        </div>
      </label>
    {/each}
  </div>
  {#snippet footer()}
    <button class="btn" onclick={() => (markOpen = false)}>Huỷ</button>
    <button class="btn primary" onclick={confirmMark} disabled={!pickedIds.length}>Xác nhận {pickedIds.length} đơn</button>
  {/snippet}
</Sheet>

<style>
  .order-row {
    align-items: flex-start;
  }
  .pick-row {
    align-items: flex-start;
    cursor: pointer;
  }
  .pick-row input {
    width: 22px;
    height: 22px;
    margin: 2px 4px 0 0;
    flex: none;
    accent-color: var(--primary);
  }
</style>
