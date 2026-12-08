<script>
  import Page from '../../lib/ui/Page.svelte';
  import SearchBox from '../../lib/ui/SearchBox.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { useLive } from '../../lib/live.svelte.js';
  import { getInventory } from '../../lib/domain/inventory.js';
  import { getSettings } from '../../lib/domain/settings.js';
  import { formatVnd, matchesSearch } from '../../lib/domain/format.js';
  import { navigate } from '../../lib/router.svelte.js';

  let q = $state('');
  let onlyWarn = $state(false);

  const inv = useLive(async () => {
    const s = await getSettings();
    return { rows: await getInventory(s), settings: s };
  }, { rows: [], settings: null });

  const shown = $derived(
    inv.value.rows.filter(
      (r) => (!onlyWarn || r.hasStale || r.hasExpiring) && matchesSearch([r.product.name, r.product.brand, r.product.spec], q),
    ),
  );
  const totalValue = $derived(inv.value.rows.reduce((s, r) => s + r.totalValue, 0));
  const totalQty = $derived(inv.value.rows.reduce((s, r) => s + r.totalQty, 0));
  const warnCount = $derived(inv.value.rows.filter((r) => r.hasStale || r.hasExpiring).length);
</script>

<Page title="Kho">
  <div class="stat-grid">
    <div class="stat"><div class="s-label">Giá trị tồn kho</div><div class="s-value num">{formatVnd(totalValue)}</div></div>
    <div class="stat"><div class="s-label">Số lượng</div><div class="s-value num">{totalQty} <span class="small muted">/ {inv.value.rows.length} SP</span></div></div>
  </div>
  <SearchBox bind:value={q} placeholder="Tìm sản phẩm trong kho" />
  {#if warnCount}
    <div class="filters">
      <button class:on={!onlyWarn} onclick={() => (onlyWarn = false)}>Tất cả</button>
      <button class:on={onlyWarn} onclick={() => (onlyWarn = true)}>Cần chú ý ({warnCount})</button>
    </div>
  {/if}

  {#if shown.length}
    <div class="list">
      {#each shown as r (r.product.id)}
        <button class="row" onclick={() => navigate(`/inventory/product/${r.product.id}`)}>
          <div class="row-main">
            <div class="row-title">{r.product.name}</div>
            <div class="row-sub">{r.product.spec ? `${r.product.spec} · ` : ''}{r.lots.length} lô · vốn TB {formatVnd(r.avgCost)}</div>
            {#if r.hasStale || r.hasExpiring || r.incomingQty}
              <div class="hstack" style="margin-top:4px;flex-wrap:wrap;gap:6px">
                {#if r.hasExpiring}<span class="chip danger">Sắp hết hạn</span>{/if}
                {#if r.hasStale}<span class="chip warn">Tồn lâu</span>{/if}
                {#if r.incomingQty}<span class="chip">Đang về {r.incomingQty}</span>{/if}
              </div>
            {/if}
          </div>
          <div class="row-end">
            <div class="num" style="font-weight:750;font-size:18px">{r.totalQty}</div>
            <div class="small muted num">{formatVnd(r.totalValue)}</div>
          </div>
          <span class="chev"><Icon name="chev" /></span>
        </button>
      {/each}
    </div>
  {:else if inv.loaded}
    <div class="empty">
      <div class="big">📦</div>
      {#if inv.value.rows.length}Không có sản phẩm phù hợp.{:else}Kho đang trống. Bấm <b>+</b> để nhập lô hàng.{/if}
    </div>
  {/if}

  <button class="fab" aria-label="Nhập lô hàng" onclick={() => navigate('/inventory/new-lot')}>+</button>
</Page>
