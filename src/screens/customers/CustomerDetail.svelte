<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import StatusChip from '../../lib/ui/StatusChip.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews, orderCode } from '../../lib/domain/orders.js';
  import { fullAddress } from '../../lib/domain/address.js';
  import { formatVnd, formatDate } from '../../lib/domain/format.js';
  import { navigate } from '../../lib/router.svelte.js';

  let { params } = $props();
  const id = Number(params.id);

  const data = useLive(async () => {
    const customer = await db.customers.get(id);
    const views = await getOrderViews((o) => o.customerId === id);
    const open = views.filter((v) => !['completed', 'cancelled'].includes(v.order.status));
    return {
      customer,
      views,
      openCount: open.length,
      deposits: open.reduce((s, v) => s + Math.max(v.totals.paid, 0), 0),
      cod: open.reduce((s, v) => s + v.totals.cod, 0),
      bought: views.filter((v) => v.order.status === 'completed').reduce((s, v) => s + v.totals.total, 0),
    };
  }, null);

  function socialHref(s) {
    if (!s) return null;
    return /^https?:\/\//i.test(s) ? s : `https://${s}`;
  }
</script>

<Page title={data.value?.customer?.name || 'Khách hàng'} back="/customers">
  {#snippet actions()}
    <button class="header-btn" onclick={() => navigate(`/customers/${id}/edit`)}>Sửa</button>
  {/snippet}
  {#if data.loaded && !data.value?.customer}
    <div class="empty">Không tìm thấy khách.</div>
  {:else if data.value}
    {@const c = data.value.customer}
    <div class="stat-grid">
      <div class="stat"><div class="s-label">Đơn đang xử lý · đã cọc</div><div class="s-value num">{data.value.openCount} · {formatVnd(data.value.deposits)}</div></div>
      <div class="stat"><div class="s-label">COD còn thu</div><div class="s-value num">{formatVnd(data.value.cod)}</div></div>
    </div>
    <button class="btn primary block" style="margin-bottom:10px" onclick={() => navigate(`/orders/new?customer=${id}`)}>+ Lên đơn cho khách</button>

    <div class="list">
      {#if c.phone}<a class="row" href="tel:{c.phone}"><Icon name="phone" size={20} /><div class="row-main">{c.phone}</div><span class="muted small">Gọi</span></a>{/if}
      {#if c.social}<a class="row" href={socialHref(c.social)} target="_blank" rel="noopener"><Icon name="link" size={20} /><div class="row-main" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{c.social}</div></a>{/if}
      <div class="row"><div class="row-main"><div class="small muted">Địa chỉ</div>{#if c.province}{fullAddress(c)}{:else}<span class="accent-text">Chưa có — cần để xuất SPX</span>{/if}</div></div>
      {#if c.note}<div class="row"><div class="row-main"><div class="small muted">Ghi chú</div>{c.note}</div></div>{/if}
    </div>

    <div class="section-title">Đơn hàng ({data.value.views.length}) · đã mua {formatVnd(data.value.bought)}</div>
    {#if data.value.views.length}
      <div class="list">
        {#each data.value.views as v (v.order.id)}
          <button class="row" onclick={() => navigate(`/orders/${v.order.id}`)}>
            <div class="row-main">
              <div class="row-title">{orderCode(v.order.id)} · {formatDate(v.order.orderDate)}</div>
              <div class="row-sub">{v.items.map((i) => `${i.productName} ×${i.qty}`).join(', ')}</div>
            </div>
            <div class="row-end">
              <div class="num">{formatVnd(v.totals.total)}</div>
              <StatusChip status={v.order.status} reason={v.order.cancelReason} />
            </div>
          </button>
        {/each}
      </div>
    {:else}
      <div class="card muted">Chưa có đơn.</div>
    {/if}
  {/if}
</Page>
