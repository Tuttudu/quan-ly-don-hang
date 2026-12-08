<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import StatusChip from '../../lib/ui/StatusChip.svelte';
  import Sheet from '../../lib/ui/Sheet.svelte';
  import DateField from '../../lib/ui/DateField.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import PaymentSheet from '../../lib/ui/PaymentSheet.svelte';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderView, setOrderStatus, cancelStockOrder, refundOverpaid } from '../../lib/domain/orders.js';
  import { formatVnd, formatDate, todayISO } from '../../lib/domain/format.js';
  import { ORDER_TYPE, PAYMENT_KIND, PAYMENT_METHOD, SHIPPING_PAID_BY } from '../../lib/domain/labels.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { params } = $props();
  const id = Number(params.id);
  const view = useLive(() => getOrderView(id), null);

  const v = $derived(view.value);
  const o = $derived(v?.order);
  const t = $derived(v?.totals);

  let payOpen = $state(false);
  let editingPayment = $state(null);
  let deliverOpen = $state(false);
  let deliverDate = $state(todayISO());
  let cancelOpen = $state(false);
  let refund = $state(0);
  let refundMethod = $state('transfer');
  let cancelReason = $state('');

  function openPay(p = null) {
    editingPayment = p;
    payOpen = true;
  }

  async function deliver() {
    try {
      await setOrderStatus(id, 'delivered', { date: deliverDate });
      deliverOpen = false;
      const after = await getOrderView(id);
      toast(after.order.status === 'completed' ? 'Đã giao & đã thu đủ → Hoàn tất' : 'Đã chuyển sang Đã giao');
    } catch (e) {
      toastError(e);
    }
  }

  async function complete() {
    try {
      if (t.remaining > 0) {
        const ok = await confirmDialog({
          title: 'Đơn vẫn còn nợ',
          message: `Còn ${formatVnd(t.remaining)} chưa thu.\nXoá nợ phần này (ghi vào giảm giá) và đánh dấu Hoàn tất?`,
          confirmText: 'Xoá nợ & Hoàn tất',
        });
        if (!ok) return;
        await setOrderStatus(id, 'completed', { writeOffRemaining: true });
      } else {
        await setOrderStatus(id, 'completed');
      }
      toast('Đơn đã Hoàn tất');
    } catch (e) {
      toastError(e);
    }
  }

  async function backTo(status, label) {
    if (!(await confirmDialog({ title: `Chuyển đơn về "${label}"?`, confirmText: 'Chuyển' }))) return;
    try {
      await setOrderStatus(id, status);
      toast(`Đã chuyển về ${label}`);
    } catch (e) {
      toastError(e);
    }
  }

  function openCancel() {
    refund = t.paid;
    refundMethod = 'transfer';
    cancelReason = '';
    cancelOpen = true;
  }

  async function doCancel() {
    try {
      await cancelStockOrder(id, { refundAmount: refund, method: refundMethod, reason: cancelReason });
      cancelOpen = false;
      toast('Đã huỷ đơn, hàng đã trả về kho');
    } catch (e) {
      toastError(e);
    }
  }

  async function doRefundOverpaid() {
    const ok = await confirmDialog({ title: 'Ghi hoàn tiền dư?', message: `Tạo giao dịch Hoàn tiền ${formatVnd(t.overpaid)} cho khách.`, confirmText: 'Ghi hoàn' });
    if (!ok) return;
    try {
      await refundOverpaid(id);
      toast('Đã ghi hoàn tiền dư');
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title="Đơn #{id}" back="/orders">
  {#snippet actions()}
    {#if o && o.status !== 'cancelled'}
      <button class="header-btn" onclick={() => navigate(`/orders/${id}/edit`)}>Sửa</button>
    {/if}
  {/snippet}

  {#if view.loaded && !v}
    <div class="empty">Không tìm thấy đơn.</div>
  {:else if v}
    <!-- Tóm tắt -->
    <div class="card">
      <div class="hstack">
        <StatusChip status={o.status} />
        <span class="chip">{ORDER_TYPE[o.type]}</span>
        <span class="spacer"></span>
        <span class="muted small">Đặt {formatDate(o.orderDate)}</span>
      </div>
      {#if o.deliveredAt}<div class="small muted" style="margin-top:6px">Giao {formatDate(o.deliveredAt)}</div>{/if}
      <div class="divider"></div>
      <div class="kv"><span>Khách phải trả</span><b class="num">{formatVnd(t.total)}</b></div>
      <div class="kv"><span>Đã trả</span><span class="num">{formatVnd(t.paid)}</span></div>
      {#if o.status !== 'cancelled'}
        <div class="kv total">
          <span>Còn phải thu</span>
          <span class="num" class:danger-text={t.remaining > 0} class:ok-text={t.remaining === 0}>{formatVnd(t.remaining)}</span>
        </div>
      {/if}
      {#if t.overpaid > 0}
        <div class="banner warn" style="margin:10px 0 0">
          <div class="b-main"><div class="b-title">Khách trả dư {formatVnd(t.overpaid)}</div>
            <button class="btn small" style="margin-top:6px" onclick={doRefundOverpaid}>Ghi hoàn tiền dư</button>
          </div>
        </div>
      {/if}
    </div>

    <!-- Nút hành động -->
    {#if o.status === 'new'}
      <div class="btn-row" style="margin-bottom:10px">
        <button class="btn primary" onclick={() => { deliverDate = todayISO(); deliverOpen = true; }}><Icon name="check" size={20} /> Đã giao</button>
        <button class="btn" onclick={() => openPay()}><Icon name="money" size={20} /> Ghi tiền</button>
      </div>
    {:else if o.status === 'delivered'}
      <div class="btn-row" style="margin-bottom:10px">
        <button class="btn primary" onclick={() => openPay()}><Icon name="money" size={20} /> Ghi tiền</button>
        <button class="btn" onclick={complete}><Icon name="check" size={20} /> Hoàn tất</button>
      </div>
    {:else if o.status === 'completed'}
      <div class="btn-row" style="margin-bottom:10px">
        <button class="btn" onclick={() => openPay()}><Icon name="money" size={20} /> Ghi tiền</button>
      </div>
    {/if}

    {#if o.status === 'cancelled' && o.cancel}
      <div class="banner info">
        <div class="b-main">
          <div class="b-title">Đơn đã huỷ ngày {formatDate(o.cancel.at)}</div>
          Hoàn cho khách {formatVnd(o.cancel.refundAmount)} · giữ lại {formatVnd(o.cancel.retainedFee)}{o.cancel.reason ? ` · Lý do: ${o.cancel.reason}` : ''}.
          Hàng đã trả về kho.
        </div>
      </div>
    {/if}

    <!-- Khách -->
    <div class="section-title">Khách hàng</div>
    {#if v.customer}
      <div class="list">
        <button class="row" onclick={() => navigate(`/customers/${v.customer.id}`)}>
          <div class="row-main">
            <div class="row-title">{v.customer.name}</div>
            <div class="row-sub">{[v.customer.phone, v.customer.address].filter(Boolean).join(' · ')}</div>
          </div>
          <span class="chev"><Icon name="chev" /></span>
        </button>
        {#if v.customer.phone}
          <a class="row" href="tel:{v.customer.phone}"><Icon name="phone" size={20} /><div class="row-main">Gọi {v.customer.phone}</div></a>
        {/if}
      </div>
    {/if}

    <!-- Sản phẩm -->
    <div class="section-title">Sản phẩm</div>
    <div class="list">
      {#each v.items as it (it.id)}
        <div class="row">
          <div class="row-main">
            <div class="row-title">{it.productName}</div>
            <div class="row-sub">{it.qty} × {formatVnd(it.unitPrice)}{it.productSpec ? ` · ${it.productSpec}` : ''}</div>
            <div class="row-sub">Giá vốn {formatVnd(it.unitCost)}/cái</div>
          </div>
          <div class="row-end num" style="font-weight:600">{formatVnd(it.qty * it.unitPrice)}</div>
        </div>
      {/each}
    </div>
    <div class="card">
      <div class="kv"><span>Tiền hàng</span><span class="num">{formatVnd(t.subtotal)}</span></div>
      {#if t.discount}<div class="kv"><span>Giảm giá{o.debtWrittenOff ? ` (gồm xoá nợ ${formatVnd(o.debtWrittenOff)})` : ''}</span><span class="num">−{formatVnd(t.discount)}</span></div>{/if}
      {#if t.shippingFee}<div class="kv"><span>Phí giao ({SHIPPING_PAID_BY[o.shippingPaidBy].toLowerCase()})</span><span class="num">{formatVnd(t.shippingFee)}</span></div>{/if}
      <div class="divider"></div>
      {#if o.status === 'cancelled'}
        <div class="kv"><span>Lời của đơn huỷ (tiền giữ lại)</span><b class="num">{formatVnd(t.profit)}</b></div>
      {:else}
        <div class="kv"><span>Giá vốn</span><span class="num">{formatVnd(t.cost)}</span></div>
        <div class="kv"><span>Lời</span><b class="num" class:ok-text={t.profit >= 0} class:danger-text={t.profit < 0}>{formatVnd(t.profit)}</b></div>
      {/if}
    </div>
    {#if o.note}
      <div class="card"><div class="small muted">Ghi chú</div>{o.note}</div>
    {/if}

    <!-- Giao dịch tiền -->
    <div class="section-title">
      <span>Giao dịch tiền</span>
      {#if o.status !== 'cancelled'}<button class="btn ghost small" onclick={() => openPay()}>+ Ghi tiền</button>{/if}
    </div>
    {#if v.payments.length}
      <div class="list">
        {#each v.payments as p (p.id)}
          <button class="row" onclick={() => openPay(p)}>
            <div class="row-main">
              <div class="row-title">{PAYMENT_KIND[p.kind]} · {PAYMENT_METHOD[p.method]}</div>
              <div class="row-sub">{formatDate(p.date)}{p.note ? ` · ${p.note}` : ''}</div>
            </div>
            <div class="row-end num" class:danger-text={p.kind === 'refund'} style="font-weight:650">
              {p.kind === 'refund' ? '−' : '+'}{formatVnd(p.amount)}
            </div>
          </button>
        {/each}
      </div>
    {:else}
      <div class="card muted">Chưa có giao dịch.</div>
    {/if}

    <!-- Thao tác khác -->
    {#if o.status !== 'cancelled'}
      <div class="section-title">Thao tác khác</div>
      <div class="btn-row">
        {#if o.status === 'delivered'}<button class="btn" onclick={() => backTo('new', 'Mới')}>Chuyển về Mới</button>{/if}
        {#if o.status === 'completed'}<button class="btn" onclick={() => backTo('delivered', 'Đã giao')}>Chuyển về Đã giao</button>{/if}
        {#if o.status === 'new'}<button class="btn danger-outline" onclick={openCancel}>Huỷ đơn</button>{/if}
      </div>
    {/if}
  {/if}
</Page>

<PaymentSheet bind:open={payOpen} orderId={id} payment={editingPayment} suggest={t?.remaining || 0} defaultKind={o?.status === 'new' && t?.paid === 0 ? 'deposit' : 'payment'} />

<Sheet bind:open={deliverOpen} title="Đánh dấu đã giao">
  <label class="field"><span class="label">Ngày giao</span><DateField bind:value={deliverDate} /></label>
  {#if t?.remaining > 0}
    <p class="muted">Đơn còn {formatVnd(t.remaining)} chưa thu — sẽ hiện trong danh sách "Chưa thu tiền".</p>
  {:else}
    <p class="muted">Đơn đã thu đủ tiền → sẽ tự chuyển Hoàn tất.</p>
  {/if}
  {#snippet footer()}
    <button class="btn primary" onclick={deliver}>Xác nhận đã giao</button>
  {/snippet}
</Sheet>

<Sheet bind:open={cancelOpen} title="Huỷ đơn #{id}">
  <p class="muted" style="margin-top:0">Hàng của đơn sẽ được trả về đúng lô trong kho. Đơn vẫn được giữ lại để xem lịch sử.</p>
  {#if t?.paid > 0}
    <label class="field">
      <span class="label">Hoàn cho khách (khách đã trả {formatVnd(t.paid)})</span>
      <MoneyInput bind:value={refund} />
      {#if refund < t.paid}<p class="hint">Giữ lại {formatVnd(t.paid - refund)} làm phí.</p>{/if}
      {#if refund > t.paid}<p class="hint danger-text">Không được hoàn nhiều hơn số đã trả.</p>{/if}
    </label>
    {#if refund > 0}
      <div class="field"><span class="label">Hình thức hoàn</span><Seg bind:value={refundMethod} options={PAYMENT_METHOD} /></div>
    {/if}
  {/if}
  <label class="field"><span class="label">Lý do{t?.paid > 0 && refund < t.paid ? ' giữ lại phí' : ''}</span><input class="input" bind:value={cancelReason} autocomplete="off" /></label>
  {#snippet footer()}
    <button class="btn" onclick={() => (cancelOpen = false)}>Không huỷ</button>
    <button class="btn danger" onclick={doCancel} disabled={refund > (t?.paid || 0)}>Huỷ đơn</button>
  {/snippet}
</Sheet>
