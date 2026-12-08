<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import DateField from '../../lib/ui/DateField.svelte';
  import Stepper from '../../lib/ui/Stepper.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import CustomerPicker from '../../lib/ui/CustomerPicker.svelte';
  import ProductPicker from '../../lib/ui/ProductPicker.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { createStockOrder, updateStockOrder, getOrderView, computeOrder } from '../../lib/domain/orders.js';
  import { planFifo, planCost, sortFifo, sellableLots } from '../../lib/domain/inventory.js';
  import { formatVnd, formatDate, formatMonthYear, todayISO } from '../../lib/domain/format.js';
  import { PAYMENT_METHOD, SHIPPING_PAID_BY } from '../../lib/domain/labels.js';
  import { navigate, goBack } from '../../lib/router.svelte.js';
  import { toast, toastError } from '../../lib/ui/feedback.svelte.js';

  let { params = {}, query = {} } = $props();
  const editId = params.id ? Number(params.id) : null;

  let loaded = $state(!editId);
  let status = $state('new');
  let customer = $state(null);
  let orderDate = $state(todayISO());
  let lines = $state([]);
  let discount = $state(0);
  let shippingFee = $state(0);
  let shippingPaidBy = $state('customer');
  let note = $state('');
  let showExtra = $state(false);

  // Tiền khách trả khi tạo đơn: mặc định = tổng tiền, loại Thanh toán
  let payAmount = $state(0);
  let payTouched = $state(false);
  let payKind = $state('payment');
  let kindTouched = $state(false);
  let payMethod = $state('transfer');

  let pickCustomer = $state(false);
  let pickProduct = $state(false);
  let saving = $state(false);
  let lineKey = 0;

  const itemsEditable = $derived(status === 'new');

  // Lô hàng + phần đang giữ cho chính đơn này (khi sửa đơn, phần đó được trả lại kho trước)
  const stock = useLive(async () => {
    const lots = await db.stockLots.toArray();
    let held = [];
    if (editId) {
      const items = await db.orderItems.where('orderId').equals(editId).toArray();
      held = items.length ? await db.lotAllocations.where('orderItemId').anyOf(items.map((i) => i.id)).toArray() : [];
    }
    const add = new Map();
    for (const a of held) add.set(a.lotId, (add.get(a.lotId) || 0) + a.qty);
    return lots.map((l) => ({ ...l, qtyRemaining: l.qtyRemaining + (add.get(l.id) || 0) }));
  }, []);

  function lotsOf(productId) {
    return sortFifo(sellableLots(stock.value.filter((l) => l.productId === productId)));
  }
  function availableOf(productId) {
    return lotsOf(productId).reduce((s, l) => s + l.qtyRemaining, 0);
  }
  function maxFor(line) {
    const others = lines.filter((l) => l !== line && l.productId === line.productId).reduce((s, l) => s + l.qty, 0);
    return Math.max(availableOf(line.productId) - others, 0);
  }

  // Ước tính giá vốn (mô phỏng FIFO trên bản sao các lô)
  const preview = $derived.by(() => {
    const pool = stock.value.map((l) => ({ ...l }));
    let cost = 0;
    let error = '';
    const lineCosts = [];
    for (const line of lines) {
      try {
        const plan = planFifo(pool.filter((l) => l.productId === line.productId), line.qty, {
          preferredLotId: line.preferredLotId ? Number(line.preferredLotId) : null,
          productName: line.productName,
        });
        for (const a of plan) pool.find((l) => l.id === a.lotId).qtyRemaining -= a.qty;
        const c = planCost(plan);
        lineCosts.push(c);
        cost += c;
      } catch (e) {
        lineCosts.push(null);
        error ||= e.message;
      }
    }
    return { cost, error, lineCosts };
  });

  const totals = $derived(
    computeOrder(
      { status: 'new', discount, shippingFee, shippingPaidBy },
      lines.map((l, i) => ({ qty: l.qty, unitPrice: l.unitPrice, costTotal: preview.lineCosts[i] ?? 0 })),
      [],
    ),
  );

  // Ô "Khách đã trả" chạy theo tổng tiền cho tới khi người dùng tự sửa
  $effect(() => {
    if (!payTouched) payAmount = totals.total;
  });
  $effect(() => {
    if (!kindTouched) payKind = payAmount > 0 && payAmount < totals.total ? 'deposit' : 'payment';
  });

  // Nạp dữ liệu khi sửa đơn / khi mở từ trang khách
  $effect(() => {
    (async () => {
      if (editId) {
        const v = await getOrderView(editId);
        if (!v) return navigate('/orders', { replace: true });
        if (v.order.status === 'cancelled') {
          toast('Đơn đã huỷ, không thể sửa.', { type: 'error' });
          return navigate(`/orders/${editId}`, { replace: true });
        }
        status = v.order.status;
        customer = v.customer;
        orderDate = v.order.orderDate;
        discount = v.order.discount || 0;
        shippingFee = v.order.shippingFee || 0;
        shippingPaidBy = v.order.shippingPaidBy || 'customer';
        note = v.order.note || '';
        showExtra = !!(discount || shippingFee || note);
        lines = v.items.map((i) => ({
          key: ++lineKey,
          productId: i.productId,
          productName: i.productName,
          spec: i.productSpec,
          qty: i.qty,
          unitPrice: i.unitPrice,
          preferredLotId: i.preferredLotId ? String(i.preferredLotId) : '',
          showLots: !!i.preferredLotId,
        }));
        loaded = true;
      } else if (query.customer) {
        customer = (await db.customers.get(Number(query.customer))) || null;
      }
    })();
  });

  function onPickProduct(p) {
    const existing = lines.find((l) => l.productId === p.id && !l.preferredLotId);
    if (existing) {
      if (existing.qty < maxFor(existing)) existing.qty += 1;
      else toast(`"${p.name}" chỉ còn ${availableOf(p.id)} trong kho.`, { type: 'error' });
      return;
    }
    lines.push({
      key: ++lineKey,
      productId: p.id,
      productName: p.name,
      spec: p.spec,
      qty: 1,
      unitPrice: p.defaultPrice || 0,
      preferredLotId: '',
      showLots: false,
    });
  }

  function lotLabel(l) {
    const parts = [`Vào ${formatDate(l.receivedDate)}`, `còn ${l.qtyRemaining}`, `vốn ${formatVnd(l.unitCost)}`];
    if (l.expiryDate) parts.push(`HSD ${formatMonthYear(l.expiryDate)}`);
    return parts.join(' · ');
  }

  async function save() {
    if (!customer) return toastError(new Error('Vui lòng chọn khách hàng.'));
    if (!lines.length) return toastError(new Error('Đơn cần ít nhất một sản phẩm.'));
    if (itemsEditable && preview.error) return toastError(new Error(preview.error));
    saving = true;
    try {
      const input = {
        customerId: customer.id,
        orderDate,
        note,
        discount,
        shippingFee,
        shippingPaidBy,
      };
      if (itemsEditable) {
        input.items = lines.map((l) => ({
          productId: l.productId,
          qty: l.qty,
          unitPrice: l.unitPrice,
          preferredLotId: l.preferredLotId ? Number(l.preferredLotId) : null,
        }));
      }
      if (editId) {
        await updateStockOrder(editId, input);
        toast('Đã lưu đơn');
        goBack(`/orders/${editId}`);
      } else {
        if (payAmount > 0) input.payment = { amount: payAmount, kind: payKind, method: payMethod, date: orderDate };
        const id = await createStockOrder(input);
        toast(`Đã tạo đơn #${id}`);
        navigate(`/orders/${id}`, { replace: true });
      }
    } catch (e) {
      toastError(e);
    } finally {
      saving = false;
    }
  }
</script>

<Page title={editId ? `Sửa đơn #${editId}` : 'Đơn hàng sẵn mới'} back={editId ? `/orders/${editId}` : '/orders'} noNav>
  {#if loaded}
    <!-- Khách hàng -->
    <div class="section-title">Khách hàng</div>
    <button class="list row" style="border:1px solid var(--line)" onclick={() => (pickCustomer = true)}>
      <div class="row-main">
        {#if customer}
          <div class="row-title">{customer.name}</div>
          <div class="row-sub">{[customer.phone, customer.address].filter(Boolean).join(' · ') || 'Bấm để đổi khách'}</div>
        {:else}
          <div class="row-title" style="color:var(--primary)">Chọn khách hoặc thêm khách mới</div>
        {/if}
      </div>
      <span class="chev"><Icon name="chev" /></span>
    </button>

    <!-- Sản phẩm -->
    <div class="section-title">
      <span>Sản phẩm (lấy từ kho)</span>
      {#if !itemsEditable}<span class="chip">Đã giao — không sửa được</span>{/if}
    </div>
    {#each lines as line, i (line.key)}
      <div class="card line">
        <div class="hstack" style="align-items:flex-start">
          <div class="row-main">
            <div class="row-title">{line.productName}</div>
            <div class="row-sub">
              {line.spec || ''}{line.spec ? ' · ' : ''}Tồn {availableOf(line.productId)}
              {#if preview.lineCosts[i] != null && line.qty}· vốn {formatVnd(Math.round(preview.lineCosts[i] / line.qty))}/cái{/if}
            </div>
          </div>
          {#if itemsEditable}
            <button class="header-btn" style="color:var(--muted);min-width:40px" aria-label="Bỏ dòng" onclick={() => lines.splice(i, 1)}>
              <Icon name="close" size={20} />
            </button>
          {/if}
        </div>
        {#if itemsEditable}
          <div class="line-inputs">
            <Stepper bind:value={line.qty} min={1} max={Math.max(maxFor(line), 1)} />
            <div style="flex:1"><MoneyInput bind:value={line.unitPrice} aria-label="Giá bán" /></div>
          </div>
          {#if lotsOf(line.productId).length > 1 || line.showLots}
            {#if line.showLots}
              <label class="field" style="margin:10px 0 0">
                <span class="label">Lấy từ lô</span>
                <select class="input" bind:value={line.preferredLotId}>
                  <option value="">Tự động — lô cũ nhất trước (FIFO)</option>
                  {#each lotsOf(line.productId) as l (l.id)}
                    <option value={String(l.id)}>{lotLabel(l)}</option>
                  {/each}
                </select>
              </label>
            {:else}
              <button class="btn ghost small" style="margin:6px -12px 0" onclick={() => (line.showLots = true)}>Chọn lô khác…</button>
            {/if}
          {/if}
        {:else}
          <div class="muted" style="margin-top:6px">{line.qty} × {formatVnd(line.unitPrice)}</div>
        {/if}
        <div class="kv" style="padding-bottom:0"><span>Thành tiền</span><b class="num">{formatVnd(line.qty * line.unitPrice)}</b></div>
        {#if itemsEditable && line.qty > maxFor(line)}
          <div class="small danger-text">Vượt số tồn ({maxFor(line)}).</div>
        {/if}
      </div>
    {/each}
    {#if itemsEditable}
      <button class="btn block" onclick={() => (pickProduct = true)}><Icon name="plus" size={20} /> Thêm sản phẩm</button>
    {/if}

    <!-- Giảm giá, phí giao, ghi chú -->
    {#if showExtra}
      <div class="section-title">Giảm giá · phí giao · ghi chú</div>
      <div class="card">
        <label class="field"><span class="label">Giảm giá (cả đơn)</span><MoneyInput bind:value={discount} /></label>
        <label class="field"><span class="label">Phí giao cho khách</span><MoneyInput bind:value={shippingFee} /></label>
        {#if shippingFee > 0}
          <div class="field"><Seg bind:value={shippingPaidBy} options={SHIPPING_PAID_BY} />
            <p class="hint">{shippingPaidBy === 'customer' ? 'Cộng vào tổng tiền khách trả.' : 'Không tính cho khách, trừ vào lời.'}</p>
          </div>
        {/if}
        <label class="field"><span class="label">Ngày đặt</span><DateField bind:value={orderDate} /></label>
        <label class="field" style="margin-bottom:0"><span class="label">Ghi chú</span><textarea class="input" bind:value={note} rows="2"></textarea></label>
      </div>
    {:else}
      <button class="btn ghost block" style="margin-top:6px" onclick={() => (showExtra = true)}>+ Giảm giá, phí giao, ngày đặt, ghi chú</button>
    {/if}

    <!-- Tổng -->
    <div class="section-title">Tổng</div>
    <div class="card">
      <div class="kv"><span>Tiền hàng</span><span class="num">{formatVnd(totals.subtotal)}</span></div>
      {#if discount}<div class="kv"><span>Giảm giá</span><span class="num">−{formatVnd(discount)}</span></div>{/if}
      {#if totals.shippingCharged}<div class="kv"><span>Phí giao</span><span class="num">{formatVnd(totals.shippingCharged)}</span></div>{/if}
      <div class="kv total"><span>Khách phải trả</span><span class="num">{formatVnd(totals.total)}</span></div>
      <div class="kv small"><span>Giá vốn (ước tính) · Lời</span><span class="num">{formatVnd(totals.cost)} · <b class:danger-text={totals.profit < 0} class:ok-text={totals.profit >= 0}>{formatVnd(totals.profit)}</b></span></div>
    </div>

    <!-- Tiền khách trả ngay -->
    {#if !editId}
      <div class="section-title">Khách đã trả</div>
      <div class="card">
        <div class="field">
          <MoneyInput bind:value={payAmount} oninput={() => (payTouched = true)} aria-label="Số tiền khách đã trả" />
          <p class="hint">
            {#if payAmount === 0}Chưa trả — sẽ ghi nợ.{:else if payAmount < totals.total}Còn thiếu {formatVnd(totals.total - payAmount)}.{:else if payAmount > totals.total}Trả dư {formatVnd(payAmount - totals.total)}.{:else}Trả đủ.{/if}
            {#if payTouched}<button type="button" class="btn ghost small" style="min-height:28px;padding:0 6px" onclick={() => { payTouched = false; }}>Điền lại bằng tổng</button>{/if}
          </p>
        </div>
        {#if payAmount > 0}
          <div class="field"><Seg bind:value={payKind} options={{ payment: 'Thanh toán', deposit: 'Cọc' }} onchange={() => (kindTouched = true)} /></div>
          <div class="field" style="margin-bottom:0"><Seg bind:value={payMethod} options={PAYMENT_METHOD} /></div>
        {/if}
      </div>
    {/if}

    {#if preview.error && itemsEditable}
      <div class="banner danger"><div class="b-main">{preview.error}</div></div>
    {/if}
  {/if}
</Page>

<div class="sticky-actions">
  <div class="inner">
    <div style="flex:1">
      <div class="small muted">Tổng</div>
      <div class="num" style="font-weight:750;font-size:19px">{formatVnd(totals.total)}</div>
    </div>
    <button class="btn primary" style="flex:1.3" onclick={save} disabled={saving || !loaded}>
      <Icon name="check" size={20} /> {editId ? 'Lưu' : 'Tạo đơn'}
    </button>
  </div>
</div>

<CustomerPicker bind:open={pickCustomer} onpick={(c) => (customer = c)} />
<ProductPicker bind:open={pickProduct} onpick={onPickProduct} stockOnly title="Thêm sản phẩm từ kho" />

<style>
  .line-inputs {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-top: 10px;
  }
</style>
