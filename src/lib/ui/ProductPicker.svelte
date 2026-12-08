<script>
  // Chọn sản phẩm: mọi sản phẩm đều chọn được; sản phẩm hay bán lên đầu; hiện "Kho dư: N".
  import Sheet from './Sheet.svelte';
  import SearchBox from './SearchBox.svelte';
  import { useLive } from '../live.svelte.js';
  import { searchProducts, listProductsForPicker } from '../domain/catalog.js';
  import { formatVnd } from '../domain/format.js';
  import { navigate } from '../router.svelte.js';

  let { open = $bindable(false), onpick, title = 'Chọn sản phẩm' } = $props();
  let q = $state('');

  const products = useLive(listProductsForPicker, []);
  const results = $derived(searchProducts(products.value, q).slice(0, 80));

  function pick(p) {
    onpick(p);
    open = false;
    q = '';
  }
</script>

<Sheet bind:open {title} full>
  <SearchBox bind:value={q} placeholder="Tên, thương hiệu, quy cách" autofocus />
  {#if results.length}
    <div class="list">
      {#each results as p (p.id)}
        <button class="row" onclick={() => pick(p)}>
          <div class="row-main">
            <div class="row-title">{p.name}</div>
            <div class="row-sub">{[p.brand, p.spec].filter(Boolean).join(' · ') || ' '}</div>
          </div>
          <div class="row-end">
            <div class="num">{formatVnd(p.defaultPrice)}</div>
            {#if p.stockQty > 0}<div class="small ok-text">Kho dư: {p.stockQty}</div>{/if}
          </div>
        </button>
      {/each}
    </div>
  {:else if products.loaded}
    <div class="empty">
      <p>Không có sản phẩm phù hợp.</p>
      <button class="btn" onclick={() => { open = false; navigate('/products/new'); }}>Thêm sản phẩm mới</button>
    </div>
  {/if}
</Sheet>
