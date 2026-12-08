<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import { db } from '../../lib/db/db.js';
  import { saveProduct, deleteProduct, productUsage } from '../../lib/domain/catalog.js';
  import { parseUsdToCents, formatVnd } from '../../lib/domain/format.js';
  import { navigate, goBack } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { params = {} } = $props();
  const id = params.id ? Number(params.id) : null;
  let p = $state({ name: '', brand: '', spec: '', defaultPrice: 0, refPriceUsdCents: 0, weightGrams: '', note: '', hidden: false });
  let usd = $state('');
  let loaded = $state(!id);
  let used = $state(0);

  $effect(() => {
    if (!id) return;
    (async () => {
      const x = await db.products.get(id);
      if (!x) return navigate('/products', { replace: true });
      p = { ...x, weightGrams: x.weightGrams ?? '' };
      usd = x.refPriceUsdCents ? (x.refPriceUsdCents / 100).toString() : '';
      used = await productUsage(id);
      loaded = true;
    })();
  });

  async function save() {
    try {
      await saveProduct({ ...p, refPriceUsdCents: parseUsdToCents(usd) });
      toast('Đã lưu sản phẩm');
      goBack('/products');
    } catch (e) {
      toastError(e);
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: `Xoá "${p.name}"?`, confirmText: 'Xoá', danger: true }))) return;
    try {
      await deleteProduct(id);
      toast('Đã xoá sản phẩm');
      navigate('/products', { replace: true });
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title={id ? 'Sửa sản phẩm' : 'Sản phẩm mới'} back="/products" noNav>
  {#if loaded}
    <div class="card" style="margin-top:4px">
      <label class="field"><span class="label">Tên sản phẩm *</span><input class="input" bind:value={p.name} autocomplete="off" placeholder="Ví dụ: Omega-3 Fish Oil" /></label>
      <div class="grid2">
        <label class="field"><span class="label">Thương hiệu</span><input class="input" bind:value={p.brand} autocomplete="off" placeholder="Kirkland" /></label>
        <label class="field"><span class="label">Quy cách</span><input class="input" bind:value={p.spec} autocomplete="off" placeholder="lọ 120 viên" /></label>
      </div>
      <label class="field"><span class="label">Giá bán mặc định</span><MoneyInput bind:value={p.defaultPrice} /></label>
      <div class="grid2">
        <label class="field"><span class="label">Giá mua tham khảo (USD)</span><input class="input money" bind:value={usd} inputmode="decimal" autocomplete="off" placeholder="0.00" /></label>
        <label class="field"><span class="label">Cân nặng (gram)</span><input class="input money" bind:value={p.weightGrams} inputmode="numeric" autocomplete="off" placeholder="cần cho SPX" /></label>
      </div>
      <label class="field"><span class="label">Ghi chú</span><textarea class="input" bind:value={p.note} rows="2"></textarea></label>
      <label class="hstack" style="min-height:44px"><input type="checkbox" bind:checked={p.hidden} style="width:22px;height:22px" /> Ẩn sản phẩm (không hiện khi tạo đơn)</label>
    </div>
    {#if id}
      <button class="list row" style="border:1px solid var(--line);margin-bottom:10px" onclick={() => navigate(`/inventory/${id}`)}>
        <div class="row-main"><div class="row-title">Kho dư: {p.stockQty || 0}</div><div class="row-sub">Giá vốn gần nhất: {p.lastCost != null ? formatVnd(p.lastCost) : 'chưa có'}</div></div>
      </button>
      {#if used}
        <p class="small muted">Sản phẩm đã có trong đơn hoặc kho nên không xoá được — có thể ẩn đi.</p>
      {:else}
        <button class="btn danger-outline block" onclick={remove}><Icon name="trash" size={20} /> Xoá sản phẩm</button>
      {/if}
    {/if}
  {/if}
</Page>

<div class="sticky-actions"><div class="inner"><button class="btn primary block" onclick={save}><Icon name="check" size={20} /> Lưu</button></div></div>
