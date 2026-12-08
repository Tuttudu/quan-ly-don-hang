<script>
  import Page from '../../lib/ui/Page.svelte';
  import Sheet from '../../lib/ui/Sheet.svelte';
  import Stepper from '../../lib/ui/Stepper.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import DateField from '../../lib/ui/DateField.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getInventory, adjustLot, deleteLot } from '../../lib/domain/inventory.js';
  import { getSettings } from '../../lib/domain/settings.js';
  import { formatVnd, formatDate, formatMonthYear, todayISO } from '../../lib/domain/format.js';
  import { lotSourceLabel, LOT_STATUS } from '../../lib/domain/labels.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { params } = $props();
  const productId = Number(params.id);
  let showEmpty = $state(false);

  const data = useLive(async () => {
    const s = await getSettings();
    const product = await db.products.get(productId);
    const rows = await getInventory({ ...s, includeEmpty: true });
    const row = rows.find((r) => r.product.id === productId);
    const adjustments = await db.stockAdjustments.where('productId').equals(productId).reverse().sortBy('id');
    return { product, row, settings: s, adjustments };
  }, null);

  const lots = $derived((data.value?.row?.lots || []).filter((l) => showEmpty || l.qtyRemaining > 0));
  const emptyCount = $derived((data.value?.row?.lots || []).filter((l) => l.qtyRemaining <= 0).length);

  let adjOpen = $state(false);
  let adjLot = $state(null);
  let adjDir = $state('minus');
  let adjQty = $state(1);
  let adjReason = $state('');
  let adjDate = $state(todayISO());

  function openAdjust(l) {
    adjLot = l;
    adjDir = 'minus';
    adjQty = 1;
    adjReason = '';
    adjDate = todayISO();
    adjOpen = true;
  }

  async function saveAdjust() {
    try {
      await adjustLot(adjLot.id, { qtyDelta: adjDir === 'minus' ? -adjQty : adjQty, reason: adjReason, date: adjDate });
      toast('Đã điều chỉnh lô');
      adjOpen = false;
    } catch (e) {
      toastError(e);
    }
  }

  async function remove(l) {
    if (!(await confirmDialog({ title: 'Xoá lô này?', message: `Lô vào ${formatDate(l.receivedDate)}, ${l.qtyRemaining} cái.`, confirmText: 'Xoá', danger: true }))) return;
    try {
      await deleteLot(l.id);
      toast('Đã xoá lô');
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title={data.value?.product?.name || 'Kho'} back="/inventory">
  {#if data.value}
    {@const row = data.value.row}
    <div class="stat-grid">
      <div class="stat"><div class="s-label">Còn bán được</div><div class="s-value num">{row?.totalQty || 0}</div></div>
      <div class="stat"><div class="s-label">Giá trị · vốn TB</div><div class="s-value num" style="font-size:16px">{formatVnd(row?.totalValue || 0)}<br /><span class="small muted">{formatVnd(row?.avgCost || 0)}/cái</span></div></div>
    </div>
    <div class="btn-row" style="margin-bottom:6px">
      <button class="btn primary" onclick={() => navigate(`/inventory/new-lot?product=${productId}`)}>+ Nhập lô</button>
      <button class="btn" onclick={() => navigate(`/products/${productId}`)}>Sản phẩm</button>
    </div>

    <div class="section-title">
      <span>Các lô (cũ nhất bán trước)</span>
      {#if emptyCount}<button class="btn ghost small" onclick={() => (showEmpty = !showEmpty)}>{showEmpty ? 'Ẩn lô đã hết' : `Hiện lô đã hết (${emptyCount})`}</button>{/if}
    </div>
    {#each lots as l (l.id)}
      <div class="card" class:stale={l.stale} class:expiring={l.expiring && l.qtyRemaining > 0}>
        <div class="hstack">
          <b class="num" style="font-size:18px">{l.qtyRemaining}<span class="muted small"> / {l.qtyIn} cái</span></b>
          <span class="spacer"></span>
          <b class="num">{formatVnd(l.unitCost)}<span class="muted small">/cái</span></b>
        </div>
        <div class="small muted" style="margin-top:4px">{lotSourceLabel(l)} · vào {formatDate(l.receivedDate)} ({l.ageDays} ngày)</div>
        {#if l.expiryDate}<div class="small" class:danger-text={l.expiring} class:muted={!l.expiring}>HSD {formatMonthYear(l.expiryDate)}{l.expired ? ' — ĐÃ HẾT HẠN' : l.expiring ? ` — còn ${l.daysToExpiry} ngày` : ''}</div>{/if}
        {#if l.note}<div class="small">{l.note}</div>{/if}
        <div class="hstack" style="margin-top:6px;flex-wrap:wrap;gap:6px">
          {#if l.status === 'incoming'}<span class="chip">{LOT_STATUS.incoming}</span>{/if}
          {#if l.stale}<span class="chip warn">Tồn lâu &gt; {data.value.settings.staleDays} ngày</span>{/if}
          {#if l.expiring && l.qtyRemaining > 0}<span class="chip danger">Sắp hết hạn</span>{/if}
        </div>
        <div class="btn-row" style="margin-top:10px">
          <button class="btn small" onclick={() => navigate(`/inventory/lot/${l.id}/edit`)}>Sửa</button>
          <button class="btn small" onclick={() => openAdjust(l)}>Điều chỉnh SL</button>
          <button class="btn small danger-outline" onclick={() => remove(l)}>Xoá</button>
        </div>
      </div>
    {:else}
      <div class="card muted">Không có lô nào còn hàng.</div>
    {/each}

    {#if data.value.adjustments.length}
      <div class="section-title">Lịch sử điều chỉnh</div>
      <div class="list">
        {#each data.value.adjustments as a (a.id)}
          <div class="row">
            <div class="row-main">
              <div class="row-title">{a.qty > 0 ? '+' : ''}{a.qty} cái</div>
              <div class="row-sub">{formatDate(a.date)}{a.reason ? ` · ${a.reason}` : ''}</div>
            </div>
            <div class="row-end num small" class:danger-text={a.costVnd > 0}>{a.costVnd > 0 ? `Lỗ ${formatVnd(a.costVnd)}` : `+${formatVnd(-a.costVnd)}`}</div>
          </div>
        {/each}
      </div>
    {/if}
  {/if}
</Page>

<Sheet bind:open={adjOpen} title="Điều chỉnh số lượng lô">
  {#if adjLot}
    <p class="muted" style="margin-top:0">Lô vào {formatDate(adjLot.receivedDate)} · đang còn {adjLot.qtyRemaining} cái · vốn {formatVnd(adjLot.unitCost)}</p>
    <div class="field"><Seg bind:value={adjDir} options={{ minus: 'Giảm (hỏng, mất, dùng)', plus: 'Tăng (kiểm kê thừa)' }} /></div>
    <div class="field"><span class="label">Số lượng</span><Stepper bind:value={adjQty} min={1} max={adjDir === 'minus' ? Math.max(adjLot.qtyRemaining, 1) : 9999} /></div>
    <label class="field"><span class="label">Lý do</span><input class="input" bind:value={adjReason} placeholder="Ví dụ: vỡ lọ, hết hạn, tặng khách" autocomplete="off" /></label>
    <label class="field"><span class="label">Ngày</span><DateField bind:value={adjDate} /></label>
    {#if adjDir === 'minus'}<p class="small danger-text">Ghi lỗ {formatVnd(adjQty * adjLot.unitCost)}.</p>{/if}
  {/if}
  {#snippet footer()}
    <button class="btn primary" onclick={saveAdjust}>Lưu điều chỉnh</button>
  {/snippet}
</Sheet>

<style>
  .card.stale {
    border-color: #efd3a6;
  }
  .card.expiring {
    border-color: #efbdb7;
    background: #fffaf9;
  }
</style>
