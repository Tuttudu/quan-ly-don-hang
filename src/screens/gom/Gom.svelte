<script>
  // Gom đơn đi mua: lấy đơn "Mới" trong khoảng ngày, gộp số lượng theo sản phẩm, copy danh sách, tạo đợt mua.
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import DateField from '../../lib/ui/DateField.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews, orderCode, lineNeed } from '../../lib/domain/orders.js';
  import { defaultGomRange, pickGomOrders, aggregateNeeds, formatBuyText, createBatch } from '../../lib/domain/batches.js';
  import { formatDate, formatUsd, todayISO } from '../../lib/domain/format.js';
  import { copyText } from '../../lib/ui/clipboard.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let from = $state('');
  let to = $state(todayISO());
  let picked = $state({});
  let ready = $state(false);

  $effect(() => {
    defaultGomRange().then((r) => {
      from = r.from;
      to = r.to;
      ready = true;
    });
  });

  const data = useLive(async () => ({ views: await getOrderViews((o) => o.status === 'new'), products: await db.products.toArray() }), { views: [], products: [] });

  const candidates = $derived(ready ? pickGomOrders(data.value.views, { from, to }) : []);

  // mặc định tích tất cả; đơn mới xuất hiện cũng được tích
  let seen = new Set();
  $effect(() => {
    for (const v of candidates) {
      if (!seen.has(v.order.id)) {
        seen.add(v.order.id);
        picked[v.order.id] = true;
      }
    }
  });

  const chosen = $derived(candidates.filter((v) => picked[v.order.id]));
  const agg = $derived(aggregateNeeds(chosen, data.value.products));

  async function copyList() {
    if (await copyText(formatBuyText(agg))) toast('Đã copy danh sách cần mua');
    else toast('Không copy được — hãy thử lại', { type: 'error' });
  }

  async function makeBatch() {
    const skipped = candidates.filter((v) => !picked[v.order.id]).map((v) => v.order.id);
    const ok = await confirmDialog({
      title: 'Tạo đợt mua?',
      message: `${chosen.length} đơn chuyển sang "Đã đặt mua".${skipped.length ? ` ${skipped.length} đơn bỏ tích sẽ để lại cho đợt sau.` : ''}`,
      confirmText: 'Tạo đợt mua',
    });
    if (!ok) return;
    try {
      const id = await createBatch({ orderIds: chosen.map((v) => v.order.id), skippedIds: skipped, from, to });
      toast('Đã tạo đợt mua');
      navigate(`/batches/${id}`);
    } catch (e) {
      toastError(e);
    }
  }

  function needText(v) {
    return v.items.filter((i) => lineNeed(i) > 0).map((i) => `${i.productName} ×${lineNeed(i)}`).join(', ');
  }
</script>

<Page title="Gom đơn đi mua">
  {#snippet actions()}
    <button class="header-btn" onclick={() => navigate('/batches')}>Đợt mua</button>
  {/snippet}
  <div class="card">
    <div class="grid2">
      <label class="field" style="margin-bottom:0"><span class="label">Từ ngày</span><DateField bind:value={from} /></label>
      <label class="field" style="margin-bottom:0"><span class="label">Đến ngày</span><DateField bind:value={to} /></label>
    </div>
    <p class="hint small muted" style="margin:8px 0 0">Đơn "Mới" đặt trong khoảng này, cộng các đơn để lại từ đợt trước.</p>
  </div>

  {#if candidates.length}
    <div class="section-title"><span>Cần mua</span><span class="muted small">{chosen.length}/{candidates.length} đơn</span></div>
    <div class="card">
      {#if agg.rows.length}
        <div class="table-head small muted"><span>Sản phẩm</span><span>Đặt</span><span>Kho dư</span><span>Cần mua</span></div>
        {#each agg.rows as r (r.productId)}
          <div class="table-row">
            <span>{r.name}{#if r.spec}<span class="muted small">{` — ${r.spec}`}</span>{/if}</span>
            <span class="num">{r.ordered}</span>
            <span class="num muted">{r.fromStock + r.received ? `−${r.fromStock + r.received}` : ''}</span>
            <b class="num">{r.need}</b>
          </div>
        {/each}
        <div class="kv total"><span>Tổng cần mua</span><span class="num">{agg.totalQty} món{agg.totalUsdCents ? ` · ~${formatUsd(agg.totalUsdCents)}` : ''}</span></div>
        {#if agg.missingPrice}<p class="small muted" style="margin:2px 0 0">Có sản phẩm chưa có giá USD tham khảo.</p>{/if}
      {:else}
        <p class="muted" style="margin:0">Chưa chọn đơn nào.</p>
      {/if}
      <div class="btn-row" style="margin-top:12px">
        <button class="btn" onclick={copyList} disabled={!agg.totalQty}><Icon name="copy" size={20} /> Copy</button>
        <button class="btn primary" onclick={makeBatch} disabled={!chosen.length}>Tạo đợt mua</button>
      </div>
    </div>

    <div class="section-title"><span>Đơn trong đợt</span>
      <button class="btn ghost small" onclick={() => { const all = chosen.length < candidates.length; picked = Object.fromEntries(candidates.map((v) => [v.order.id, all])); }}>{chosen.length < candidates.length ? 'Chọn tất cả' : 'Bỏ chọn tất cả'}</button>
    </div>
    <div class="list">
      {#each candidates as v (v.order.id)}
        <label class="row pick-row">
          <input type="checkbox" bind:checked={picked[v.order.id]} />
          <div class="row-main">
            <div class="hstack"><span class="row-title">{v.customer?.name || '(không rõ khách)'}</span><span class="muted small">{orderCode(v.order.id)}</span></div>
            <div class="row-sub">{needText(v)}</div>
            <div class="row-sub">{formatDate(v.order.orderDate)}{v.order.deferred ? ' · để lại từ đợt trước' : ''}{v.totals.paid <= 0 ? ' · ' : ''}{#if v.totals.paid <= 0}<span class="danger-text">chưa cọc</span>{/if}</div>
          </div>
        </label>
      {/each}
    </div>
    <p class="small muted">Bỏ tích đơn muốn để đợt sau — đơn đó vẫn được gom ở lần tới.</p>
  {:else if data.loaded && ready}
    <div class="empty"><div class="big">🛒</div>Không có đơn "Mới" nào cần mua trong khoảng ngày này.</div>
  {/if}
</Page>

<style>
  .table-head,
  .table-row {
    display: grid;
    grid-template-columns: 1fr 40px 54px 64px;
    gap: 6px;
    align-items: baseline;
    padding: 6px 0;
  }
  .table-head span:not(:first-child),
  .table-row > :not(:first-child) {
    text-align: right;
  }
  .table-row {
    border-top: 1px solid var(--line);
  }
</style>
