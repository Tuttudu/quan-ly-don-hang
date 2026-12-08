<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import StatusChip from '../../lib/ui/StatusChip.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews } from '../../lib/domain/orders.js';
  import { customerBalance } from '../../lib/domain/debt.js';
  import { formatVnd, formatDate } from '../../lib/domain/format.js';
  import { PAYMENT_KIND, PAYMENT_METHOD } from '../../lib/domain/labels.js';
  import { navigate } from '../../lib/router.svelte.js';

  let { params } = $props();
  const id = Number(params.id);
  let tab = $state('orders');

  const data = useLive(async () => {
    const customer = await db.customers.get(id);
    const views = (await getOrderViews()).filter((v) => v.order.customerId === id);
    const payments = (await db.payments.where('customerId').equals(id).toArray()).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
    return { customer, views, payments, balance: customerBalance(views, id) };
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
    {@const b = data.value.balance}
    <div class="stat-grid">
      <div class="stat"><div class="s-label">Còn nợ (đã giao)</div><div class="s-value num" class:danger-text={b.owed > 0}>{formatVnd(b.owed)}</div></div>
      <div class="stat"><div class="s-label">Chưa giao, còn phải thu</div><div class="s-value num">{formatVnd(b.pending)}</div></div>
    </div>
    {#if b.overpaid > 0}
      <div class="banner warn"><div class="b-main">Khách đang trả dư tổng {formatVnd(b.overpaid)} — mở từng đơn để ghi hoàn tiền dư.</div></div>
    {/if}
    <div class="btn-row" style="margin-bottom:10px">
      <button class="btn primary" onclick={() => navigate(`/orders/new?customer=${id}`)}>+ Tạo đơn</button>
      {#if b.owed + b.pending > 0}
        <button class="btn" onclick={() => navigate(`/customers/${id}/collect`)}><Icon name="money" size={20} /> Thu nợ gộp</button>
      {/if}
    </div>

    <div class="list">
      {#if c.phone}<a class="row" href="tel:{c.phone}"><Icon name="phone" size={20} /><div class="row-main">{c.phone}</div><span class="muted small">Gọi</span></a>{/if}
      {#if c.social}<a class="row" href={socialHref(c.social)} target="_blank" rel="noopener"><Icon name="link" size={20} /><div class="row-main" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{c.social}</div></a>{/if}
      {#if c.address}<div class="row"><div class="row-main"><div class="small muted">Địa chỉ</div>{c.address}</div></div>{/if}
      {#if c.note}<div class="row"><div class="row-main"><div class="small muted">Ghi chú</div>{c.note}</div></div>{/if}
      {#if !c.phone && !c.social && !c.address && !c.note}<div class="row muted">Chưa có thông tin liên hệ.</div>{/if}
    </div>

    <div class="seg" style="margin:16px 0 10px">
      <button class:on={tab === 'orders'} onclick={() => (tab = 'orders')}>Đơn hàng ({data.value.views.length})</button>
      <button class:on={tab === 'payments'} onclick={() => (tab = 'payments')}>Giao dịch ({data.value.payments.length})</button>
    </div>

    {#if tab === 'orders'}
      {#if data.value.views.length}
        <div class="list">
          {#each data.value.views as v (v.order.id)}
            <button class="row" onclick={() => navigate(`/orders/${v.order.id}`)}>
              <div class="row-main">
                <div class="row-title">#{v.order.id} · {formatDate(v.order.orderDate)}</div>
                <div class="row-sub">{v.items.map((i) => `${i.productName} ×${i.qty}`).join(', ')}</div>
              </div>
              <div class="row-end">
                <div class="num">{formatVnd(v.totals.total)}</div>
                <StatusChip status={v.order.status} />
                {#if v.totals.remaining > 0}<div class="small danger-text num">Còn {formatVnd(v.totals.remaining)}</div>{/if}
              </div>
            </button>
          {/each}
        </div>
      {:else}
        <div class="card muted">Chưa có đơn.</div>
      {/if}
    {:else if data.value.payments.length}
      <div class="list">
        {#each data.value.payments as p (p.id)}
          <button class="row" onclick={() => navigate(`/orders/${p.orderId}`)}>
            <div class="row-main">
              <div class="row-title">{PAYMENT_KIND[p.kind]} · đơn #{p.orderId}</div>
              <div class="row-sub">{formatDate(p.date)} · {PAYMENT_METHOD[p.method]}{p.note ? ` · ${p.note}` : ''}</div>
            </div>
            <div class="row-end num" class:danger-text={p.kind === 'refund'} style="font-weight:650">{p.kind === 'refund' ? '−' : '+'}{formatVnd(p.amount)}</div>
          </button>
        {/each}
      </div>
    {:else}
      <div class="card muted">Chưa có giao dịch.</div>
    {/if}
  {/if}
</Page>
