<script>
  // Kho dư: sản phẩm có tồn > 0, số lượng, giá vốn gần nhất, số ngày tồn.
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import ProductPicker from '../../lib/ui/ProductPicker.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { stockRows } from '../../lib/domain/stock.js';
  import { formatVnd, formatDate } from '../../lib/domain/format.js';
  import { navigate } from '../../lib/router.svelte.js';

  const rows = useLive(async () => stockRows(await db.products.toArray()), []);
  const totalQty = $derived(rows.value.reduce((s, r) => s + r.qty, 0));
  const totalValue = $derived(rows.value.reduce((s, r) => s + (r.value || 0), 0));
  let pick = $state(false);
</script>

<Page title="Kho dư">
  {#if rows.value.length}
    <div class="stat-grid">
      <div class="stat"><div class="s-label">Tổng tồn</div><div class="s-value num">{totalQty} món</div></div>
      <div class="stat"><div class="s-label">Giá trị (giá vốn)</div><div class="s-value num">{formatVnd(totalValue)}</div></div>
    </div>
    <div class="list">
      {#each rows.value as r (r.product.id)}
        <button class="row" onclick={() => navigate(`/inventory/${r.product.id}`)}>
          <div class="row-main">
            <div class="row-title">{r.product.name}</div>
            <div class="row-sub">{[r.product.spec, r.unitCost != null ? `vốn ${formatVnd(r.unitCost)}/cái` : 'chưa có giá vốn'].filter(Boolean).join(' · ')}</div>
            {#if r.days != null}<div class="row-sub" class:accent-text={r.days > 30}>Tồn {r.days} ngày (nhập {formatDate(r.product.lastStockInAt)})</div>{/if}
          </div>
          <div class="row-end"><div class="num" style="font-weight:750;font-size:19px">{r.qty}</div></div>
          <span class="chev"><Icon name="chev" /></span>
        </button>
      {/each}
    </div>
  {:else if rows.loaded}
    <div class="empty"><div class="big">📦</div>Kho dư đang trống.<p class="small">Hàng dư từ đợt mua, đơn huỷ và hàng hoàn sẽ tự vào đây.</p></div>
  {/if}
  <button class="btn block" style="margin-top:12px" onclick={() => (pick = true)}><Icon name="plus" size={20} /> Nhập / điều chỉnh tay</button>
</Page>

<ProductPicker bind:open={pick} onpick={(p) => navigate(`/inventory/${p.id}?adjust=1`)} title="Chọn sản phẩm" />
