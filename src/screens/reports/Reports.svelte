<script>
  import Page from '../../lib/ui/Page.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews, latestRate, makeEstimator } from '../../lib/domain/orders.js';
  import { monthlyReport } from '../../lib/domain/reports.js';
  import { formatVnd, todayISO } from '../../lib/domain/format.js';

  let month = $state(todayISO().slice(0, 7));

  const data = useLive(async () => {
    const [views, products, rate] = await Promise.all([getOrderViews(), db.products.toArray(), latestRate()]);
    return { views, products, estimate: makeEstimator(new Map(products.map((p) => [p.id, p])), rate) };
  }, null);

  const r = $derived(data.value ? monthlyReport(data.value.views, month, { products: data.value.products, estimateUnitCost: data.value.estimate }) : null);

  function shift(n) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  const label = $derived(`Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`);
</script>

<Page title="Báo cáo" back="/more">
  <div class="hstack" style="margin-bottom:10px">
    <button class="btn small" onclick={() => shift(-1)}>‹</button>
    <b style="flex:1;text-align:center">{label}</b>
    <button class="btn small" onclick={() => shift(1)} disabled={month >= todayISO().slice(0, 7)}>›</button>
  </div>
  {#if r}
    <div class="stat-grid">
      <div class="stat"><div class="s-label">Lời{r.costIsEstimate ? ' (tạm tính)' : ''}</div><div class="s-value num" class:danger-text={r.profit < 0} class:ok-text={r.profit >= 0}>{formatVnd(r.profit)}</div></div>
      <div class="stat"><div class="s-label">Số đơn</div><div class="s-value num">{r.orderCount}</div></div>
    </div>
    <div class="card">
      <div class="kv"><span>Doanh thu (tiền hàng − giảm giá)</span><span class="num">{formatVnd(r.revenue)}</span></div>
      <div class="kv"><span>Giá vốn{r.costIsEstimate ? ' (có phần tạm tính)' : ''}</span><span class="num">−{formatVnd(r.cost)}</span></div>
      {#if r.shipByMe}<div class="kv"><span>Phí ship mình trả</span><span class="num">−{formatVnd(r.shipByMe)}</span></div>{/if}
      {#if r.cancelledResult}<div class="kv"><span>Đơn huỷ/hoàn (tiền giữ lại − chi phí)</span><span class="num">{formatVnd(r.cancelledResult)}</span></div>{/if}
      <div class="kv total"><span>Lời</span><span class="num">{formatVnd(r.profit)}</span></div>
      <div class="kv small"><span>Đơn huỷ · hàng hoàn</span><span>{r.cancelledCount} · {r.returnedCount}</span></div>
      {#if r.costMissing}<p class="small accent-text" style="margin:6px 0 0">Có đơn chưa đủ dữ liệu giá vốn (sản phẩm chưa có giá USD) — lời chưa tính phần đó.</p>{/if}
    </div>

    <div class="section-title">Hiện tại</div>
    <div class="card">
      <div class="kv"><span>Tiền cọc đang giữ (đơn chưa gửi)</span><span class="num">{formatVnd(r.depositHeld)}</span></div>
      <div class="kv"><span>COD chưa về</span><span class="num">{formatVnd(r.codPending)}</span></div>
      <div class="kv"><span>Giá trị kho dư</span><span class="num">{formatVnd(r.stockValue)}{r.stockNoCost ? '*' : ''}</span></div>
      {#if r.stockNoCost}<p class="small muted" style="margin:4px 0 0">* chưa gồm sản phẩm chưa có giá vốn.</p>{/if}
    </div>

    {#if r.productRows.length}
      <div class="section-title">Lời theo sản phẩm</div>
      <div class="list">
        {#each r.productRows as p (p.productId)}
          <div class="row">
            <div class="row-main">
              <div class="row-title">{p.name}</div>
              <div class="row-sub">{p.qty} cái · bán {formatVnd(p.revenue)} · vốn {formatVnd(p.cost)}{p.estimate ? ' (tạm tính)' : ''}{p.missing ? ' · thiếu giá vốn' : ''}</div>
            </div>
            <div class="row-end num" style="font-weight:650" class:danger-text={p.profit < 0}>{formatVnd(p.profit)}</div>
          </div>
        {/each}
      </div>
      <p class="small muted">Lời theo sản phẩm chưa trừ giảm giá và phí ship của đơn.</p>
    {/if}
  {/if}
</Page>
