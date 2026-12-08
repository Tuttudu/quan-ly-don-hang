<script>
  // Đợt mua: nhận hàng (số thực nhận, giá USD, tỷ giá, phí ship) → giá vốn, phân hàng cho đơn, hàng dư vào kho.
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import DateField from '../../lib/ui/DateField.svelte';
  import Stepper from '../../lib/ui/Stepper.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import StatusChip from '../../lib/ui/StatusChip.svelte';
  import ProductPicker from '../../lib/ui/ProductPicker.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getBatchView, computeBatchCosts, allocateBatch, receiveBatch, updateBatchCosts, deferOrder, deleteBatch, aggregateNeeds, formatBuyText } from '../../lib/domain/batches.js';
  import { orderCode, lineNeed } from '../../lib/domain/orders.js';
  import { formatVnd, formatDate, todayISO, parseUsdToCents } from '../../lib/domain/format.js';
  import { BATCH_STATUS, SHIP_SPLIT } from '../../lib/domain/labels.js';
  import { copyText } from '../../lib/ui/clipboard.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { params } = $props();
  const id = Number(params.id);

  const data = useLive(async () => ({ view: await getBatchView(id), products: new Map((await db.products.toArray()).map((p) => [p.id, p])) }), null);

  // Biểu mẫu nhận hàng / sửa giá vốn
  let form = $state(null);
  let editing = $state(false);
  let pickExtra = $state(false);
  let busy = $state(false);

  function initForm() {
    const { batch, items } = data.value.view;
    const received = batch.status === 'received';
    form = {
      receivedDate: batch.receivedDate || todayISO(),
      rate: batch.rate || 0,
      shipFeeVnd: batch.shipFeeVnd || 0,
      shipSplit: batch.shipSplit || 'qty',
      items: items.map((i) => ({
        id: i.id,
        productId: i.productId,
        name: i.productName,
        spec: i.productSpec,
        qtyNeeded: i.qtyNeeded,
        qtyReceived: received ? i.qtyReceived || 0 : i.qtyNeeded,
        usd: i.usdCents ? (i.usdCents / 100).toString() : '',
        manual: i.unitCostManual != null,
        unitCostManual: i.unitCostManual ?? 0,
      })),
    };
  }

  $effect(() => {
    if (data.value?.view && !form) initForm();
  });

  const costRows = $derived(
    form
      ? form.items.map((i) => ({
          qtyReceived: i.qtyReceived,
          usdCents: parseUsdToCents(i.usd),
          weightGrams: data.value.products.get(i.productId)?.weightGrams || 0,
          unitCostManual: i.manual ? i.unitCostManual : null,
        }))
      : [],
  );
  const costs = $derived(form ? computeBatchCosts({ items: costRows, rate: form.rate, shipFeeVnd: form.shipFeeVnd, shipSplit: form.shipSplit }) : { units: [] });

  // Xem trước phân hàng (trước khi nhận)
  const preview = $derived.by(() => {
    if (!form || data.value?.view.batch.status !== 'ordered') return null;
    const orders = data.value.view.orders.filter((v) => v.order.status === 'purchased').map((v) => ({ order: v.order, items: v.items }));
    const received = new Map();
    for (const i of form.items) received.set(i.productId, (received.get(i.productId) || 0) + (i.qtyReceived || 0));
    return allocateBatch(orders, received);
  });

  function addExtra(p) {
    if (form.items.some((i) => i.productId === p.id)) return toast('Sản phẩm đã có trong danh sách', { type: 'error' });
    form.items.push({ id: null, productId: p.id, name: p.name, spec: p.spec, qtyNeeded: 0, qtyReceived: 1, usd: p.refPriceUsdCents ? (p.refPriceUsdCents / 100).toString() : '', manual: false, unitCostManual: 0 });
  }

  function payload() {
    return {
      receivedDate: form.receivedDate,
      rate: form.rate,
      shipFeeVnd: form.shipFeeVnd,
      shipSplit: form.shipSplit,
      items: form.items.map((i) => ({ id: i.id, productId: i.productId, qtyReceived: i.qtyReceived, usdCents: parseUsdToCents(i.usd), unitCostManual: i.manual ? i.unitCostManual : null })),
    };
  }

  async function receive() {
    const total = form.items.reduce((s, i) => s + (i.qtyReceived || 0), 0);
    const ok = await confirmDialog({
      title: 'Xác nhận nhận hàng?',
      message: `Nhận ${total} món. ${preview ? `${preview.complete.size} đơn đủ hàng → "Đã có hàng"` : ''}${preview && preview.surplus.size ? `, dư ${[...preview.surplus.values()].reduce((s, n) => s + n, 0)} món → kho dư` : ''}. Sau khi nhận chỉ sửa được giá vốn, không sửa số lượng.`,
      confirmText: 'Nhận hàng',
    });
    if (!ok) return;
    busy = true;
    try {
      const r = await receiveBatch(id, payload());
      toast(`Đã nhận hàng · ${r.completeOrders} đơn đủ hàng${r.shortOrders ? ` · ${r.shortOrders} đơn thiếu` : ''}`);
      form = null;
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
    }
  }

  async function saveCosts() {
    busy = true;
    try {
      await updateBatchCosts(id, payload());
      toast('Đã cập nhật giá vốn');
      editing = false;
      form = null;
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
    }
  }

  async function defer(orderId) {
    try {
      await deferOrder(orderId);
      toast('Đã chuyển sang đợt sau');
    } catch (e) {
      toastError(e);
    }
  }

  async function copyList() {
    const v = data.value.view;
    const agg = aggregateNeeds([], []);
    agg.toBuy = v.items.filter((i) => i.qtyNeeded > 0).map((i) => ({ name: i.productName, spec: i.productSpec, need: i.qtyNeeded, usdCents: i.usdCents }));
    agg.totalQty = agg.toBuy.reduce((s, r) => s + r.need, 0);
    agg.totalUsdCents = agg.toBuy.reduce((s, r) => s + r.need * (r.usdCents || 0), 0);
    agg.missingPrice = agg.toBuy.some((r) => !r.usdCents);
    if (await copyText(formatBuyText(agg, v.batch.sentDate))) toast('Đã copy danh sách');
  }

  async function remove() {
    if (!(await confirmDialog({ title: 'Xoá đợt mua?', message: 'Các đơn trong đợt quay về "Mới" và được gom ở lần tới.', confirmText: 'Xoá', danger: true }))) return;
    try {
      await deleteBatch(id);
      toast('Đã xoá đợt mua');
      navigate('/batches', { replace: true });
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title="Đợt mua" back="/batches">
  {#if data.loaded && !data.value?.view}
    <div class="empty">Không tìm thấy đợt mua.</div>
  {:else if data.value?.view && form}
    {@const v = data.value.view}
    {@const b = v.batch}
    {@const received = b.status === 'received'}
    {@const canEdit = !received || editing}
    <div class="card">
      <div class="hstack"><b>Gửi danh sách {formatDate(b.sentDate)}</b><span class="spacer"></span><span class="chip" class:warn={!received} class:ok={received}>{BATCH_STATUS[b.status]}</span></div>
      <div class="small muted" style="margin-top:4px">{v.orders.length} đơn{b.rangeFrom ? ` · đơn từ ${formatDate(b.rangeFrom)} đến ${formatDate(b.rangeTo)}` : ''}{received ? ` · nhận ${formatDate(b.receivedDate)}` : ''}</div>
      {#if !received}
        <div class="btn-row" style="margin-top:10px">
          <button class="btn small" onclick={copyList}><Icon name="copy" size={18} /> Copy danh sách</button>
          <button class="btn small danger-outline" onclick={remove}>Xoá đợt</button>
        </div>
      {/if}
    </div>

    {#if v.short.length}
      <div class="banner warn"><div class="b-main"><div class="b-title">Nhận thiếu — {v.short.length} đơn chưa đủ hàng</div>Đơn giữ "Đã đặt mua". Bấm "Chuyển sang đợt sau" để gom lại phần còn thiếu ở lần tới.</div></div>
    {/if}

    <div class="section-title">
      <span>{received ? 'Hàng đã nhận & giá vốn' : 'Nhận hàng'}</span>
      {#if received && !editing}<button class="btn small" onclick={() => (editing = true)}>Sửa giá vốn</button>{/if}
    </div>
    <div class="card">
      {#if !received}
        <label class="field"><span class="label">Ngày nhận</span><DateField bind:value={form.receivedDate} /></label>
      {/if}
      <div class="grid2">
        <label class="field"><span class="label">Tỷ giá (VND/USD)</span><MoneyInput bind:value={form.rate} disabled={!canEdit} /></label>
        <label class="field"><span class="label">Tổng phí ship Mỹ → VN</span><MoneyInput bind:value={form.shipFeeVnd} disabled={!canEdit} /></label>
      </div>
      <div class="field" style="margin-bottom:0"><span class="label">Chia phí ship</span>
        {#if canEdit}<Seg bind:value={form.shipSplit} options={SHIP_SPLIT} />{:else}<div>{SHIP_SPLIT[form.shipSplit]}</div>{/if}
        {#if costs.weightFallback}<p class="hint accent-text">Có sản phẩm chưa có cân nặng → đang chia theo số lượng.</p>{/if}
      </div>
    </div>

    {#each form.items as it, k (it.id ?? 'x' + it.productId)}
      <div class="card">
        <div class="hstack" style="align-items:flex-start">
          <div class="row-main">
            <div class="row-title">{it.name}</div>
            <div class="row-sub">{it.spec || ''}{it.spec ? ' · ' : ''}{it.qtyNeeded ? `cần ${it.qtyNeeded}` : 'gửi thêm ngoài danh sách'}</div>
          </div>
          {#if !received && !it.id}<button class="header-btn" style="color:var(--muted);min-width:40px" aria-label="Bỏ" onclick={() => form.items.splice(k, 1)}><Icon name="close" size={20} /></button>{/if}
        </div>
        <div class="grid2" style="margin-top:8px">
          <div class="field" style="margin-bottom:0"><span class="label">Thực nhận</span>
            {#if !received}<Stepper bind:value={it.qtyReceived} min={0} />{:else}<div class="num" style="font-size:18px;font-weight:650">{it.qtyReceived}</div>{/if}
          </div>
          <label class="field" style="margin-bottom:0"><span class="label">Giá mua (USD/cái)</span><input class="input money" bind:value={it.usd} inputmode="decimal" autocomplete="off" placeholder="0.00" disabled={!canEdit} /></label>
        </div>
        {#if !received && it.qtyNeeded}
          {#if it.qtyReceived < it.qtyNeeded}<div class="small danger-text" style="margin-top:6px">Thiếu {it.qtyNeeded - it.qtyReceived}</div>
          {:else if it.qtyReceived > it.qtyNeeded}<div class="small ok-text" style="margin-top:6px">Dư {it.qtyReceived - it.qtyNeeded} → kho dư</div>{/if}
        {/if}
        <div class="kv" style="padding-bottom:0;margin-top:6px">
          <span>Giá vốn/cái</span>
          {#if it.manual && canEdit}
            <div style="width:55%"><MoneyInput bind:value={it.unitCostManual} /></div>
          {:else}
            <b class="num">{it.qtyReceived ? formatVnd(costs.units[k]) : '—'}</b>
          {/if}
        </div>
        {#if canEdit && it.qtyReceived}
          <label class="hstack small" style="min-height:36px"><input type="checkbox" class="check" bind:checked={it.manual} onchange={() => { if (it.manual) it.unitCostManual = costs.units[k]; }} /> Sửa tay giá vốn</label>
        {/if}
        {#if received && data.value.view.items[k]?.surplusQty}<div class="small ok-text">Dư {data.value.view.items[k].surplusQty} → kho dư</div>{/if}
      </div>
    {/each}

    {#if !received}
      <button class="btn block" onclick={() => (pickExtra = true)}><Icon name="plus" size={20} /> Sản phẩm khác gửi thêm</button>
      {#if preview}
        <div class="card" style="margin-top:10px">
          <b>Xem trước phân hàng</b> <span class="small muted">(đơn đặt trước được trước)</span>
          <div class="kv"><span>Đơn đủ hàng → "Đã có hàng"</span><b>{preview.complete.size}</b></div>
          <div class="kv"><span>Đơn còn thiếu</span><b class:danger-text={v.orders.filter((x) => x.order.status === 'purchased').length - preview.complete.size > 0}>{v.orders.filter((x) => x.order.status === 'purchased').length - preview.complete.size}</b></div>
          <div class="kv"><span>Hàng dư vào kho</span><b>{[...preview.surplus.values()].reduce((s, n) => s + n, 0)}</b></div>
        </div>
      {/if}
      <button class="btn primary block" style="margin-top:12px" onclick={receive} disabled={busy}><Icon name="check" size={20} /> Nhận hàng</button>
    {:else if editing}
      <div class="btn-row">
        <button class="btn" onclick={() => { editing = false; form = null; }}>Huỷ</button>
        <button class="btn primary" onclick={saveCosts} disabled={busy}>Lưu giá vốn</button>
      </div>
    {/if}

    <div class="section-title">Đơn trong đợt</div>
    <div class="list">
      {#each v.orders as o (o.order.id)}
        {@const waiting = o.items.filter((i) => lineNeed(i) > 0)}
        <div class="row" style="align-items:flex-start">
          <button class="row-main" style="all:unset;flex:1;cursor:pointer" onclick={() => navigate(`/orders/${o.order.id}`)}>
            <div class="hstack"><span class="row-title">{o.customer?.name}</span><span class="muted small">{orderCode(o.order.id)}</span></div>
            <div class="row-sub">{o.items.map((i) => `${i.productName} ×${i.qty}`).join(', ')}</div>
            {#if received && o.order.status === 'purchased' && waiting.length}
              <div class="row-sub danger-text">Thiếu: {waiting.map((i) => `${i.productName} ×${lineNeed(i)}`).join(', ')}</div>
            {/if}
          </button>
          <div class="row-end">
            <StatusChip status={o.order.status} reason={o.order.cancelReason} />
            {#if received && o.order.status === 'purchased'}<button class="btn small" style="margin-top:6px" onclick={() => defer(o.order.id)}>Chuyển sang đợt sau</button>{/if}
          </div>
        </div>
      {:else}
        <div class="row muted">Không còn đơn nào trong đợt.</div>
      {/each}
    </div>
  {/if}
</Page>

<ProductPicker bind:open={pickExtra} onpick={addExtra} title="Sản phẩm gửi thêm" />
