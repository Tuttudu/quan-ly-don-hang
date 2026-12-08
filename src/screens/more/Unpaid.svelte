<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews } from '../../lib/domain/orders.js';
  import { unpaidDelivered } from '../../lib/domain/debt.js';
  import { formatVnd, formatDate } from '../../lib/domain/format.js';
  import { navigate } from '../../lib/router.svelte.js';

  const list = useLive(async () => unpaidDelivered(await getOrderViews()), []);
  const total = $derived(list.value.reduce((s, v) => s + v.totals.remaining, 0));
</script>

<Page title="Chưa thu tiền" back="/more">
  <div class="stat-grid">
    <div class="stat"><div class="s-label">Tổng khách còn nợ</div><div class="s-value num danger-text">{formatVnd(total)}</div></div>
    <div class="stat"><div class="s-label">Số đơn</div><div class="s-value num">{list.value.length}</div></div>
  </div>
  {#if list.value.length}
    <div class="list">
      {#each list.value as v (v.order.id)}
        <button class="row" onclick={() => navigate(`/orders/${v.order.id}`)}>
          <div class="row-main">
            <div class="row-title">{v.customer?.name} <span class="muted small">#{v.order.id}</span></div>
            <div class="row-sub">Giao {formatDate(v.order.deliveredAt)} · {v.customer?.phone || ''}</div>
          </div>
          <div class="row-end">
            <div class="num danger-text" style="font-weight:650">{formatVnd(v.totals.remaining)}</div>
            <span class="chip" class:danger={v.daysOwed > 14} class:warn={v.daysOwed > 3 && v.daysOwed <= 14}>{v.daysOwed} ngày</span>
          </div>
          <span class="chev"><Icon name="chev" /></span>
        </button>
      {/each}
    </div>
  {:else if list.loaded}
    <div class="empty"><div class="big">🎉</div>Không có đơn nào đã giao mà còn nợ.</div>
  {/if}
</Page>
