<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import StatusChip from '../../lib/ui/StatusChip.svelte';
  import Sheet from '../../lib/ui/Sheet.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import PaymentSheet from '../../lib/ui/PaymentSheet.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderView, addPayment, setOrdersStatus, statusMoves, cancelOrder, confirmMessage, orderCode, lineNeed, lineCost, setTrackingCode } from '../../lib/domain/orders.js';
  import { deferOrder } from '../../lib/domain/batches.js';
  import { fullAddress } from '../../lib/domain/address.js';
  import { formatVnd, formatDate } from '../../lib/domain/format.js';
  import { ORDER_STATUS, PAYMENT_KIND, SHIPPING_PAID_BY, CANCEL_REASON } from '../../lib/domain/labels.js';
  import { copyText } from '../../lib/ui/clipboard.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { params } = $props();
  const id = Number(params.id);

  const data = useLive(async () => {
    const v = await getOrderView(id);
    if (!v) return null;
    const batch = v.order.batchId ? await db.batches.get(v.order.batchId) : null;
    return { ...v, batch };
  }, null);

  let payOpen = $state(false);
  let editPayment = $state(null);
  let cancelOpen = $state(false);
  let returned = $state(false);
  let refund = $state(0);
  let refundMode = $state('keep');
  let returnShipFee = $state(0);
  let cancelNote = $state('');
  let tracking = $state('');
  let trackingInit = false;

  $effect(() => {
    if (data.value && !trackingInit) {
      tracking = data.value.order.trackingCode || '';
      trackingInit = true;
    }
  });

  const moves = $derived(data.value ? statusMoves(data.value.order.status) : { next: null, prev: null });

  async function go(target) {
    const v = data.value;
    if (target === 'completed' && v.totals.cod > 0) {
      const ok = await confirmDialog({ title: 'Hoàn tất mà chưa ghi COD?', message: `Đơn còn ${formatVnd(v.totals.cod)} COD chưa ghi. Muốn ghi tiền COD thì dùng nút "Ghi COD đã nhận".`, confirmText: 'Vẫn hoàn tất' });
      if (!ok) return;
    }
    if (target === 'ready' && v.items.some((i) => lineNeed(i) > 0)) {
      const ok = await confirmDialog({ title: 'Đánh dấu đã có hàng?', message: 'Phần hàng còn chờ sẽ được coi là đã nhận (chưa có giá vốn — lời sẽ là tạm tính). Thường nên nhận hàng qua Đợt mua.', confirmText: 'Đánh dấu' });
      if (!ok) return;
    }
    try {
      await setOrdersStatus([id], target);
      toast(`Đã chuyển sang "${ORDER_STATUS[target]}"`);
    } catch (e) {
      toastError(e);
    }
  }

  async function codReceived() {
    try {
      await addPayment({ orderId: id, amount: data.value.totals.cod, kind: 'cod', note: 'COD từ SPX' });
      toast('Đã ghi COD · đơn hoàn tất');
    } catch (e) {
      toastError(e);
    }
  }

  async function saveTracking() {
    await setTrackingCode(id, tracking);
    toast('Đã lưu mã vận đơn');
  }

  async function copyConfirm() {
    if (await copyText(confirmMessage(data.value))) toast('Đã copy tin nhắn xác nhận');
    else toast('Không copy được — hãy thử lại', { type: 'error' });
  }

  async function defer() {
    try {
      await deferOrder(id);
      toast('Đã chuyển sang đợt sau (về "Mới")');
    } catch (e) {
      toastError(e);
    }
  }

  function openCancel(isReturn) {
    returned = isReturn;
    refundMode = data.value.order.status === 'new' && !isReturn ? 'refund' : 'keep';
    refund = refundMode === 'refund' ? Math.max(data.value.totals.paid, 0) : 0;
    returnShipFee = 0;
    cancelNote = '';
    cancelOpen = true;
  }

  $effect(() => {
    if (!cancelOpen || !data.value) return;
    if (refundMode === 'keep') refund = 0;
    else if (refundMode === 'refund') refund = Math.max(data.value.totals.paid, 0);
  });

  async function doCancel() {
    try {
      await cancelOrder(id, { returned, refundAmount: refund, returnShipFee, note: cancelNote });
      cancelOpen = false;
      toast(returned ? 'Đã ghi hàng hoàn · hàng về kho dư' : 'Đã huỷ đơn');
    } catch (e) {
      toastError(e);
    }
  }

  function itemInfo(i) {
    const parts = [];
    if (i.fromStockQty) parts.push(`${i.fromStockQty} từ kho dư`);
    if (i.receivedQty) parts.push(`${i.receivedQty} đã nhận`);
    const need = lineNeed(i);
    if (need) parts.push(`chờ ${need}`);
    const c = lineCost(i);
    if (c.known && i.qty) parts.push(`vốn ${formatVnd(Math.round(c.cost / i.qty))}/cái`);
    return parts.join(' · ');
  }
</script>

<Page title={data.value ? orderCode(id) : 'Đơn hàng'} back="/orders">
  {#snippet actions()}
    {#if data.value && data.value.order.status !== 'cancelled'}
      <button class="header-btn" onclick={() => navigate(`/orders/${id}/edit`)}>Sửa</button>
    {/if}
  {/snippet}
  {#if data.loaded && !data.value}
    <div class="empty">Không tìm thấy đơn.</div>
  {:else if data.value}
    {@const v = data.value}
    {@const o = v.order}
    {@const t = v.totals}
    <div class="card">
      <div class="hstack"><StatusChip status={o.status} reason={o.cancelReason} />{#if o.status === 'new' && t.paid <= 0}<span class="chip danger">Chưa cọc</span>{/if}<span class="spacer"></span><span class="muted small">Đặt {formatDate(o.orderDate)}</span></div>
      {#if o.status !== 'cancelled'}
        <div class="btn-row" style="margin-top:10px">
          {#if moves.prev}<button class="btn small" onclick={() => go(moves.prev)}><Icon name="undo" size={18} /> {ORDER_STATUS[moves.prev]}</button>{/if}
          {#if moves.next}<button class="btn small primary" onclick={() => go(moves.next)}>{ORDER_STATUS[moves.next]} →</button>{/if}
        </div>
      {:else}
        <p class="small muted" style="margin:8px 0 0">{CANCEL_REASON[o.cancelReason]} ngày {formatDate(o.cancelledDate)} (khi đang "{ORDER_STATUS[o.statusBeforeCancel]}"){o.cancelNote ? ` — ${o.cancelNote}` : ''}{o.returnShipFee ? ` · phí ship hoàn ${formatVnd(o.returnShipFee)}` : ''}</p>
      {/if}
      {#if v.batch}
        <button class="btn ghost small" style="margin:6px -12px 0" onclick={() => navigate(`/batches/${v.batch.id}`)}>Đợt mua ngày {formatDate(v.batch.sentDate)} →</button>
      {/if}
    </div>

    {#if o.status === 'purchased' && v.batch?.status === 'received'}
      <div class="banner warn">
        <div class="b-main"><div class="b-title">Nhận thiếu hàng</div>Đợt mua đã về nhưng chưa đủ hàng cho đơn này.
          <div style="margin-top:8px"><button class="btn small" onclick={defer}>Chuyển sang đợt sau</button></div>
        </div>
      </div>
    {/if}

    {#if o.status === 'sent' || o.status === 'completed'}
      <div class="card">
        <label class="field" style="margin-bottom:0"><span class="label">Mã vận đơn SPX</span>
          <div class="hstack"><input class="input" bind:value={tracking} autocomplete="off" autocapitalize="characters" placeholder="Không bắt buộc" />
            {#if tracking !== (o.trackingCode || '')}<button class="btn small primary" onclick={saveTracking}>Lưu</button>{/if}
          </div>
        </label>
      </div>
    {/if}

    <div class="section-title">Khách & giao hàng</div>
    <div class="list">
      <button class="row" onclick={() => navigate(`/customers/${o.customerId}`)}>
        <div class="row-main">
          <div class="row-title">{v.customer?.name || '(không rõ khách)'}</div>
          <div class="row-sub">Giao: {o.ship?.name} · {o.ship?.phone || 'chưa có SĐT'}</div>
          <div class="row-sub">{fullAddress(o.ship) || 'Chưa có địa chỉ'}</div>
          {#if o.shipNote}<div class="row-sub">Lưu ý giao: {o.shipNote}</div>{/if}
        </div>
        <span class="chev"><Icon name="chev" /></span>
      </button>
    </div>

    <div class="section-title">Sản phẩm</div>
    <div class="list">
      {#each v.items as i (i.id)}
        <div class="row">
          <div class="row-main">
            <div class="row-title">{i.productName}</div>
            <div class="row-sub">{[i.productSpec, `${i.qty} × ${formatVnd(i.unitPrice)}`].filter(Boolean).join(' · ')}</div>
            {#if itemInfo(i)}<div class="row-sub">{itemInfo(i)}</div>{/if}
          </div>
          <div class="row-end num">{formatVnd(i.qty * i.unitPrice)}</div>
        </div>
      {/each}
    </div>

    <div class="card" style="margin-top:10px">
      <div class="kv"><span>Tiền hàng</span><span class="num">{formatVnd(t.subtotal)}</span></div>
      {#if t.discount}<div class="kv"><span>Giảm giá</span><span class="num">−{formatVnd(t.discount)}</span></div>{/if}
      {#if t.shippingFee}<div class="kv"><span>Phí ship SPX ({SHIPPING_PAID_BY[o.shippingPaidBy]})</span><span class="num">{formatVnd(t.shippingFee)}</span></div>{/if}
      <div class="kv total"><span>Tổng tiền</span><span class="num">{formatVnd(t.total)}</span></div>
      <div class="kv"><span>Đã trả</span><span class="num">{formatVnd(t.paid)}</span></div>
      {#if o.status !== 'cancelled'}
        <div class="kv total"><span>COD cần thu</span><span class="num accent-text">{formatVnd(t.cod)}</span></div>
        {#if t.overpaid}<div class="kv"><span class="accent-text">Khách trả dư</span><span class="num accent-text">{formatVnd(t.overpaid)}</span></div>{/if}
      {/if}
      <div class="divider"></div>
      <div class="kv small">
        <span>{o.status === 'cancelled' ? 'Kết quả (tiền giữ lại − chi phí)' : t.costIsEstimate ? 'Lời (tạm tính)' : 'Giá vốn · Lời'}</span>
        {#if !t.costKnown}
          <span class="muted">chưa đủ dữ liệu giá vốn</span>
        {:else}
          <span class="num">{o.status === 'cancelled' ? '' : `${formatVnd(t.cost)} · `}<b class:danger-text={t.profit < 0} class:ok-text={t.profit >= 0}>{formatVnd(t.profit)}</b></span>
        {/if}
      </div>
    </div>

    {#if o.status === 'sent' && t.cod > 0}
      <button class="btn primary block" style="margin-top:10px" onclick={codReceived}><Icon name="money" size={20} /> Ghi COD đã nhận {formatVnd(t.cod)}</button>
    {/if}
    <button class="btn block" style="margin-top:10px" onclick={copyConfirm}><Icon name="copy" size={20} /> Copy tin nhắn xác nhận</button>

    <div class="section-title">
      <span>Giao dịch tiền</span>
      <button class="btn small" onclick={() => { editPayment = null; payOpen = true; }}>+ Ghi tiền</button>
    </div>
    {#if v.payments.length}
      <div class="list">
        {#each v.payments as p (p.id)}
          <button class="row" onclick={() => { editPayment = p; payOpen = true; }}>
            <div class="row-main">
              <div class="row-title">{PAYMENT_KIND[p.kind]}</div>
              <div class="row-sub">{formatDate(p.date)}{p.note ? ` · ${p.note}` : ''}</div>
            </div>
            <div class="row-end num" class:danger-text={p.kind === 'refund'} style="font-weight:650">{p.kind === 'refund' ? '−' : '+'}{formatVnd(p.amount)}</div>
          </button>
        {/each}
      </div>
    {:else}
      <div class="card muted">Chưa có giao dịch.</div>
    {/if}

    {#if o.note}
      <div class="section-title">Ghi chú</div>
      <div class="card" style="white-space:pre-wrap">{o.note}</div>
    {/if}

    {#if ['new', 'purchased', 'ready'].includes(o.status)}
      <button class="btn danger-outline block" style="margin-top:18px" onclick={() => openCancel(false)}>Huỷ đơn…</button>
    {:else if o.status === 'sent'}
      <button class="btn danger-outline block" style="margin-top:18px" onclick={() => openCancel(true)}>Hàng hoàn (khách không nhận)…</button>
    {/if}
  {/if}
</Page>

<PaymentSheet bind:open={payOpen} orderId={id} payment={editPayment} suggest={data.value?.totals.cod || 0} defaultKind={data.value?.order.status === 'sent' ? 'cod' : 'deposit'} />

<Sheet bind:open={cancelOpen} title={returned ? 'Hàng hoàn' : 'Huỷ đơn'}>
  {#if data.value}
    {@const t = data.value.totals}
    <p style="margin-top:0" class="muted">
      {#if returned}Hàng của đơn được cộng vào kho dư.{:else if data.value.order.status === 'new'}Hàng đã lấy từ kho dư (nếu có) được trả về kho.{:else}Hàng của đơn được cộng vào kho dư (phần chưa về sẽ thành hàng dư khi đợt mua về).{/if}
      Khách đã trả {formatVnd(t.paid)}.
    </p>
    {#if returned}
      <label class="field"><span class="label">Phí ship hoàn SPX tính (chi phí)</span><MoneyInput bind:value={returnShipFee} /></label>
    {/if}
    {#if t.paid > 0}
      <div class="field"><span class="label">Tiền khách đã trả</span><Seg bind:value={refundMode} options={{ keep: 'Giữ lại', refund: 'Hoàn hết', part: 'Hoàn một phần' }} /></div>
      {#if refundMode === 'part'}<label class="field"><span class="label">Số tiền hoàn</span><MoneyInput bind:value={refund} /></label>{/if}
    {/if}
    <label class="field"><span class="label">Lý do / ghi chú</span><input class="input" bind:value={cancelNote} autocomplete="off" /></label>
  {/if}
  {#snippet footer()}
    <button class="btn" onclick={() => (cancelOpen = false)}>Đóng</button>
    <button class="btn danger" onclick={doCancel}>{returned ? 'Ghi hàng hoàn' : 'Huỷ đơn'}</button>
  {/snippet}
</Sheet>
