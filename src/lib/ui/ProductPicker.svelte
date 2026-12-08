<script>
  // Chọn sản phẩm: sản phẩm hay bán lên đầu, hiện số tồn kho.
  import Sheet from './Sheet.svelte';
  import SearchBox from './SearchBox.svelte';
  import { db } from '../db/db.js';
  import { useLive } from '../live.svelte.js';
  import { searchProducts, listProductsForPicker } from '../domain/catalog.js';
  import { sellableLots } from '../domain/inventory.js';
  import { formatVnd } from '../domain/format.js';
  import { navigate } from '../router.svelte.js';

  /** stockOnly: chỉ chọn được sản phẩm còn hàng. outOfStockHint: chữ hiện cạnh "Hết hàng". */
  let { open = $bindable(false), onpick, stockOnly = false, title = 'Chọn sản phẩm', outOfStockHint = '' } = $props();
  let q = $state('');

  const data = useLive(async () => {
    const [products, lots] = await Promise.all([listProductsForPicker(), db.stockLots.toArray()]);
    const stock = new Map();
    for (const l of sellableLots(lots)) stock.set(l.productId, (stock.get(l.productId) || 0) + l.qtyRemaining);
    return { products, stock };
  }, { products: [], stock: new Map() });

  const results = $derived(searchProducts(data.value.products, q).slice(0, 80));

  function pick(p) {
    onpick(p, data.value.stock.get(p.id) || 0);
    open = false;
    q = '';
  }
</script>

<Sheet bind:open {title} full>
  <SearchBox bind:value={q} placeholder="Tên, thương hiệu, quy cách" autofocus />
  {#if results.length}
    <div class="list">
      {#each results as p (p.id)}
        {@const qty = data.value.stock.get(p.id) || 0}
        <button class="row" onclick={() => pick(p)} disabled={stockOnly && qty <= 0} class:dim={stockOnly && qty <= 0}>
          <div class="row-main">
            <div class="row-title">{p.name}</div>
            <div class="row-sub">{[p.brand, p.spec].filter(Boolean).join(' · ') || ' '}</div>
          </div>
          <div class="row-end">
            <div class="num">{formatVnd(p.defaultPrice)}</div>
            <div class="small" class:danger-text={qty <= 0} class:muted={qty > 0}>{qty > 0 ? `Tồn ${qty}` : outOfStockHint ? `Hết hàng · ${outOfStockHint}` : 'Hết hàng'}</div>
          </div>
        </button>
      {/each}
    </div>
  {:else if data.loaded}
    <div class="empty">
      <p>Không có sản phẩm phù hợp.</p>
      <button class="btn" onclick={() => { open = false; navigate('/products/new'); }}>Thêm sản phẩm mới</button>
    </div>
  {/if}
</Sheet>

<style>
  .dim {
    opacity: 0.45;
  }
</style>
