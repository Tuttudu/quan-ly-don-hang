<script>
  // Kho dư của một sản phẩm: số tồn, lịch sử nhập/xuất, điều chỉnh tay.
  import Page from '../../lib/ui/Page.svelte';
  import Sheet from '../../lib/ui/Sheet.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { adjustStock, stockMovesOf } from '../../lib/domain/stock.js';
  import { orderCode } from '../../lib/domain/orders.js';
  import { formatVnd, formatDate, daysBetween, todayISO } from '../../lib/domain/format.js';
  import { STOCK_MOVE } from '../../lib/domain/labels.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { toast, toastError } from '../../lib/ui/feedback.svelte.js';

  let { params, query = {} } = $props();
  const id = Number(params.id);

  const data = useLive(async () => ({ product: await db.products.get(id), moves: await stockMovesOf(id) }), null);

  let open = $state(query.adjust === '1');
  let dir = $state('in');
  let qty = $state(1);
  let cost = $state(0);
  let reason = $state('');

  $effect(() => {
    if (open && data.value?.product) cost = data.value.product.lastCost || 0;
  });

  async function save() {
    try {
      const n = Math.floor(Number(qty) || 0);
      await adjustStock(id, { delta: dir === 'in' ? n : -n, unitCost: dir === 'in' ? cost : null, reason });
      toast('Đã điều chỉnh kho');
      open = false;
      qty = 1;
      reason = '';
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title={data.value?.product?.name || 'Kho'} back="/inventory">
  {#if data.value?.product}
    {@const p = data.value.product}
    <div class="stat-grid">
      <div class="stat"><div class="s-label">Tồn kho dư</div><div class="s-value num">{p.stockQty || 0}</div></div>
      <div class="stat"><div class="s-label">Giá vốn gần nhất</div><div class="s-value num">{p.lastCost != null ? formatVnd(p.lastCost) : '—'}</div></div>
    </div>
    {#if p.lastStockInAt && p.stockQty > 0}<p class="small muted">Nhập gần nhất {formatDate(p.lastStockInAt)} · tồn {daysBetween(p.lastStockInAt, todayISO())} ngày</p>{/if}
    <button class="btn primary block" onclick={() => (open = true)}>Điều chỉnh tay (hỏng, kiểm kê, nhập thêm)</button>

    <div class="section-title">Lịch sử</div>
    {#if data.value.moves.length}
      <div class="list">
        {#each data.value.moves as m (m.id)}
          <button class="row" onclick={() => m.orderId ? navigate(`/orders/${m.orderId}`) : m.batchId ? navigate(`/batches/${m.batchId}`) : null}>
            <div class="row-main">
              <div class="row-title">{STOCK_MOVE[m.kind] || m.kind}{m.orderId ? ` · ${orderCode(m.orderId)}` : ''}</div>
              <div class="row-sub">{formatDate(m.date)}{m.unitCost != null ? ` · vốn ${formatVnd(m.unitCost)}` : ''}{m.note ? ` · ${m.note}` : ''}</div>
            </div>
            <div class="row-end num" style="font-weight:700" class:ok-text={m.qty > 0} class:danger-text={m.qty < 0}>{m.qty > 0 ? '+' : ''}{m.qty}</div>
          </button>
        {/each}
      </div>
    {:else}
      <div class="card muted">Chưa có nhập/xuất kho.</div>
    {/if}
  {:else if data.loaded}
    <div class="empty">Không tìm thấy sản phẩm.</div>
  {/if}
</Page>

<Sheet bind:open title="Điều chỉnh kho dư">
  <div class="field"><Seg bind:value={dir} options={{ in: 'Cộng vào kho', out: 'Trừ khỏi kho' }} /></div>
  <label class="field"><span class="label">Số lượng</span><input class="input money" type="text" inputmode="numeric" bind:value={qty} /></label>
  {#if dir === 'in'}<label class="field"><span class="label">Giá vốn/cái (không bắt buộc)</span><MoneyInput bind:value={cost} /></label>{/if}
  <label class="field"><span class="label">Lý do</span><input class="input" bind:value={reason} autocomplete="off" placeholder={dir === 'in' ? 'Kiểm kê thừa, nhập thêm…' : 'Hàng hỏng, kiểm kê thiếu…'} /></label>
  {#snippet footer()}
    <button class="btn" onclick={() => (open = false)}>Đóng</button>
    <button class="btn primary" onclick={save}>Lưu</button>
  {/snippet}
</Sheet>
