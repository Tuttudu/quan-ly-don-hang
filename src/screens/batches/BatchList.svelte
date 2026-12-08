<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { useLive } from '../../lib/live.svelte.js';
  import { listBatches } from '../../lib/domain/batches.js';
  import { formatDate } from '../../lib/domain/format.js';
  import { BATCH_STATUS } from '../../lib/domain/labels.js';
  import { navigate } from '../../lib/router.svelte.js';

  const list = useLive(listBatches, []);
</script>

<Page title="Đợt mua" back="/more">
  {#if list.value.length}
    <div class="list">
      {#each list.value as b (b.batch.id)}
        <button class="row" onclick={() => navigate(`/batches/${b.batch.id}`)}>
          <div class="row-main">
            <div class="row-title">Gửi danh sách {formatDate(b.batch.sentDate)}</div>
            <div class="row-sub">{b.orderCount} đơn · cần {b.qtyNeeded} món{b.batch.status === 'received' ? ` · nhận ${b.qtyReceived} ngày ${formatDate(b.batch.receivedDate)}` : ''}</div>
          </div>
          <div class="row-end">
            <span class="chip" class:warn={b.batch.status === 'ordered'} class:ok={b.batch.status === 'received' && !b.shortCount} class:danger={b.shortCount > 0}>
              {b.shortCount ? `Thiếu ${b.shortCount} đơn` : BATCH_STATUS[b.batch.status]}
            </span>
          </div>
          <span class="chev"><Icon name="chev" /></span>
        </button>
      {/each}
    </div>
  {:else if list.loaded}
    <div class="empty"><div class="big">📦</div>Chưa có đợt mua nào. Vào <a href="#/gom">Gom đơn</a> để tạo.</div>
  {/if}
</Page>
