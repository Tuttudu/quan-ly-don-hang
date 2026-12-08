<script>
  import Page from '../../lib/ui/Page.svelte';
  import SearchBox from '../../lib/ui/SearchBox.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { searchProducts } from '../../lib/domain/catalog.js';
  import { sellableLots } from '../../lib/domain/inventory.js';
  import { formatVnd, formatUsd } from '../../lib/domain/format.js';
  import { navigate } from '../../lib/router.svelte.js';

  let q = $state('');
  let showHidden = $state(false);

  const data = useLive(async () => {
    const [products, lots] = await Promise.all([db.products.toArray(), db.stockLots.toArray()]);
    const stock = new Map();
    for (const l of sellableLots(lots)) stock.set(l.productId, (stock.get(l.productId) || 0) + l.qtyRemaining);
    return { products, stock };
  }, { products: [], stock: new Map() });

  const hiddenCount = $derived(data.value.products.filter((p) => p.hidden).length);
  const shown = $derived(
    searchProducts(data.value.products, q)
      .filter((p) => showHidden || !p.hidden)
      .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
  );
</script>

<Page title="Sản phẩm" back="/more">
  <SearchBox bind:value={q} placeholder="Tên, thương hiệu, quy cách" />
  {#if hiddenCount}
    <div class="filters">
      <button class:on={!showHidden} onclick={() => (showHidden = false)}>Đang bán</button>
      <button class:on={showHidden} onclick={() => (showHidden = true)}>Gồm cả đã ẩn ({hiddenCount})</button>
    </div>
  {/if}
  {#if shown.length}
    <div class="list">
      {#each shown as p (p.id)}
        <button class="row" onclick={() => navigate(`/products/${p.id}`)} style:opacity={p.hidden ? 0.55 : 1}>
          <div class="row-main">
            <div class="row-title">{p.name}{p.hidden ? ' (đã ẩn)' : ''}</div>
            <div class="row-sub">{[p.brand, p.spec, p.refPriceUsdCents ? formatUsd(p.refPriceUsdCents) : ''].filter(Boolean).join(' · ') || ' '}</div>
          </div>
          <div class="row-end">
            <div class="num">{formatVnd(p.defaultPrice)}</div>
            <div class="small muted">Tồn {data.value.stock.get(p.id) || 0}</div>
          </div>
          <span class="chev"><Icon name="chev" /></span>
        </button>
      {/each}
    </div>
  {:else if data.loaded}
    <div class="empty"><div class="big">🏷️</div>{data.value.products.length ? 'Không tìm thấy sản phẩm.' : 'Chưa có sản phẩm. Bấm + để thêm.'}</div>
  {/if}
  <button class="fab" aria-label="Thêm sản phẩm" onclick={() => navigate('/products/new')}>+</button>
</Page>
