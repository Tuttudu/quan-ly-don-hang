<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import DateField from '../../lib/ui/DateField.svelte';
  import Stepper from '../../lib/ui/Stepper.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import CustomerPicker from '../../lib/ui/CustomerPicker.svelte';
  import ProductPicker from '../../lib/ui/ProductPicker.svelte';
  import AddressFields from '../../lib/ui/AddressFields.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { createOrder, updateOrder, getOrderView, computeOrder, defaultDeposit, itemsEditable, confirmMessage } from '../../lib/domain/orders.js';
  import { getSettings, DEFAULT_SETTINGS } from '../../lib/domain/settings.js';
  import { fullAddress } from '../../lib/domain/address.js';
  import { formatVnd, todayISO } from '../../lib/domain/format.js';
  import { SHIPPING_PAID_BY } from '../../lib/domain/labels.js';
  import { copyText } from '../../lib/ui/clipboard.js';
  import { navigate, goBack } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { params = {}, query = {} } = $props();
  const editId = params.id ? Number(params.id) : null;

  let loaded = $state(!editId);
  let canEditItems = $state(true);
  let customer = $state(null);
  let ship = $state({ name: '', phone: '', street: '', ward: '', province: '' });
  let editShip = $state(false);
  let orderDate = $state(todayISO());
  let lines = $state([]);
  let discount = $state(0);
  let shippingFee = $state(0);
  let shippingPaidBy = $state('customer');
  let note = $state('');
  let shipNote = $state('');
  let showExtra = $state(false);
  let paidBefore = $state(0); // khi sửa đơn: số khách đã trả

  // Tiền khách trả khi lên đơn: mặc định = mức cọc × số sản phẩm
  let payAmount = $state(0);
  let payTouched = $state(false);

  let pickCustomer = $state(false);
  let pickProduct = $state(false);
  let saving = $state(false);
  let lineKey = 0;
  // Hàng kho dư đơn này đang giữ (khi sửa đơn, phần đó được tính là còn trong kho)
  let heldStock = new Map();

  const settings = useLive(getSettings, DEFAULT_SETTINGS);
  const products = useLive(async () => new Map((await db.products.toArray()).map((p) => [p.id, p])), new Map());

  function stockOf(productId) {
    return (products.value.get(productId)?.stockQty || 0) + (heldStock.get(productId) || 0);
  }
  /** Số lấy từ kho dư của mỗi dòng (dòng trên được ưu tiên). */
  const fromStock = $derived.by(() => {
    const used = new Map();
    return lines.map((l) => {
      if (!l.useStock) return 0;
      const left = stockOf(l.productId) - (used.get(l.productId) || 0);
      const n = Math.max(Math.min(l.qty, left), 0);
      used.set(l.productId, (used.get(l.productId) || 0) + n);
      return n;
    });
  });

  const totals = $derived(
    computeOrder(
      { status: 'new', discount, shippingFee, shippingPaidBy },
      lines.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice })),
      paidBefore || payAmount ? [{ kind: 'payment', amount: editId ? paidBefore : payAmount }] : [],
    ),
  );
  const totalQty = $derived(lines.reduce((s, l) => s + l.qty, 0));

  $effect(() => {
    if (!editId && !payTouched) payAmount = Math.min(defaultDeposit(lines, settings.value.depositPerItem), totals.total);
  });

  // Phí ship mặc định từ Cài đặt (đơn mới)
  let feeInit = false;
  $effect(() => {
    if (editId || feeInit || !settings.loaded) return;
    feeInit = true;
    shippingFee = settings.value.defaultShippingFee || 0;
    shippingPaidBy = settings.value.defaultShippingPaidBy || 'customer';
  });

  function setCustomer(c) {
    customer = c;
    ship = { name: c.name, phone: c.phone || '', street: c.street || '', ward: c.ward || '', province: c.province || '' };
    editShip = !c.province;
  }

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
        canEditItems = itemsEditable(v.order, v.items);
        customer = v.customer;
        ship = { name: '', phone: '', street: '', ward: '', province: '', ...v.order.ship };
        orderDate = v.order.orderDate;
        discount = v.order.discount || 0;
        shippingFee = v.order.shippingFee || 0;
        shippingPaidBy = v.order.shippingPaidBy || 'customer';
        note = v.order.note || '';
        shipNote = v.order.shipNote || '';
        paidBefore = v.totals.paid;
        showExtra = true;
        heldStock = new Map();
        for (const i of v.items) heldStock.set(i.productId, (heldStock.get(i.productId) || 0) + (i.fromStockQty || 0));
        lines = v.items.map((i) => ({ key: ++lineKey, productId: i.productId, productName: i.productName, spec: i.productSpec, qty: i.qty, unitPrice: i.unitPrice, useStock: i.fromStockQty > 0, fromStockQty: i.fromStockQty }));
        loaded = true;
      } else if (query.customer) {
        const c = await db.customers.get(Number(query.customer));
        if (c) setCustomer(c);
      }
    })();
  });

  async function onPickProduct(p) {
    const existing = lines.find((l) => l.productId === p.id);
    if (existing) {
      existing.qty += 1;
      return;
    }
    const line = { key: ++lineKey, productId: p.id, productName: p.name, spec: p.spec, qty: 1, unitPrice: p.defaultPrice || 0, useStock: false };
    lines.push(line);
    const free = stockOf(p.id);
    if (free > 0) {
      const ok = await confirmDialog({ title: 'Lấy từ kho dư?', message: `Kho dư còn ${free} "${p.name}". Lấy hàng kho dư cho đơn này thay vì mua mới?`, confirmText: 'Lấy từ kho dư', cancelText: 'Mua mới' });
      const l = lines.find((x) => x.key === line.key);
      if (l) l.useStock = ok;
    }
  }

  function stockText(i) {
    const l = lines[i];
    const fs = fromStock[i];
    if (!l.useStock) return '';
    if (fs >= l.qty) return `Lấy ${fs} từ kho dư`;
    if (fs === 0) return 'Kho dư đã hết — sẽ mua mới';
    return `Lấy ${fs} từ kho dư · mua thêm ${l.qty - fs}`;
  }

  function payFull() {
    payTouched = true;
    payAmount = totals.total;
  }

  async function copyConfirm() {
    const view = {
      order: { id: editId || 0, discount, shippingFee, shippingPaidBy },
      customer,
      items: lines.map((l) => ({ productName: l.productName, productSpec: l.spec, qty: l.qty, unitPrice: l.unitPrice })),
      totals,
    };
    let text = confirmMessage(view);
    if (!editId) text = text.replace(/^Xác nhận đơn DH0000/, 'Xác nhận đơn');
    if (await copyText(text)) toast('Đã copy tin nhắn xác nhận');
    else toast('Không copy được — hãy thử lại', { type: 'error' });
  }

  async function save() {
    if (!customer) return toastError(new Error('Vui lòng chọn khách hàng.'));
    if (!lines.length) return toastError(new Error('Đơn cần ít nhất một sản phẩm.'));
    saving = true;
    try {
      const input = { customerId: customer.id, orderDate, note, shipNote, discount, shippingFee, shippingPaidBy, ship: { ...ship } };
      if (canEditItems) input.items = lines.map((l, i) => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice, fromStockQty: fromStock[i] }));
      if (editId) {
        await updateOrder(editId, input);
        toast('Đã lưu đơn');
        goBack(`/orders/${editId}`);
      } else {
        if (payAmount > 0) input.payment = { amount: payAmount, kind: payAmount >= totals.total ? 'payment' : 'deposit', date: orderDate };
        const id = await createOrder(input);
        toast('Đã tạo đơn');
        navigate(`/orders/${id}`, { replace: true });
      }
    } catch (e) {
      toastError(e);
    } finally {
      saving = false;
    }
  }
</script>

<Page title={editId ? 'Sửa đơn' : 'Lên đơn'} back={editId ? `/orders/${editId}` : '/orders'} noNav>
  {#if loaded}
    <!-- Khách hàng -->
    <div class="section-title">Khách hàng</div>
    <button class="list row" style="border:1px solid var(--line)" onclick={() => (pickCustomer = true)}>
      <div class="row-main">
        {#if customer}
          <div class="row-title">{customer.name}</div>
          <div class="row-sub">{customer.phone || 'Chưa có SĐT'} · bấm để đổi khách</div>
        {:else}
          <div class="row-title" style="color:var(--primary)">Chọn khách hoặc thêm khách mới</div>
        {/if}
      </div>
      <span class="chev"><Icon name="chev" /></span>
    </button>

    {#if customer}
      <div class="card ship">
        {#if editShip}
          <div class="hstack" style="margin-bottom:6px"><b>Giao tới</b><span class="spacer"></span>
            {#if ship.province && ship.ward && ship.street}<button class="btn ghost small" onclick={() => (editShip = false)}>Xong</button>{/if}
          </div>
          <div class="grid2">
            <label class="field"><span class="label">Người nhận</span><input class="input" bind:value={ship.name} autocomplete="off" /></label>
            <label class="field"><span class="label">SĐT nhận</span><input class="input" bind:value={ship.phone} inputmode="tel" autocomplete="off" /></label>
          </div>
          <AddressFields bind:value={ship} />
          {#if !customer.province}<p class="hint small muted" style="margin:0">Địa chỉ này sẽ được lưu cho khách.</p>{/if}
        {:else}
          <button class="ship-view" onclick={() => (editShip = true)}>
            <div class="small muted">Giao tới · bấm để sửa</div>
            <div>{ship.name} · {ship.phone || 'chưa có SĐT'}</div>
            <div class="muted">{fullAddress(ship)}</div>
          </button>
        {/if}
      </div>
    {/if}

    <!-- Sản phẩm -->
    <div class="section-title">
      <span>Sản phẩm</span>
      {#if !canEditItems}<span class="chip">Đã đặt mua — không sửa được</span>{/if}
    </div>
    {#each lines as line, i (line.key)}
      {@const stock = stockOf(line.productId)}
      <div class="card line">
        <div class="hstack" style="align-items:flex-start">
          <div class="row-main">
            <div class="row-title">{line.productName}</div>
            <div class="row-sub">{line.spec || ''}{line.spec && stock ? ' · ' : ''}{#if stock}<span class="ok-text">Kho dư: {stock}</span>{/if}</div>
          </div>
          {#if canEditItems}
            <button class="header-btn" style="color:var(--muted);min-width:40px" aria-label="Bỏ dòng" onclick={() => lines.splice(i, 1)}>
              <Icon name="close" size={20} />
            </button>
          {/if}
        </div>
        {#if canEditItems}
          <div class="line-inputs">
            <Stepper bind:value={line.qty} min={1} />
            <div style="flex:1"><MoneyInput bind:value={line.unitPrice} aria-label="Giá bán" /></div>
          </div>
          {#if stock > 0 || line.useStock}
            <label class="hstack stock-toggle">
              <input type="checkbox" class="check" bind:checked={line.useStock} />
              <span>Lấy từ kho dư{#if line.useStock}<span class="muted"> — {stockText(i)}</span>{/if}</span>
            </label>
          {/if}
        {:else}
          <div class="muted" style="margin-top:6px">{line.qty} × {formatVnd(line.unitPrice)}{line.fromStockQty ? ` · ${line.fromStockQty} lấy từ kho dư` : ''}</div>
        {/if}
        <div class="kv" style="padding-bottom:0"><span>Thành tiền</span><b class="num">{formatVnd(line.qty * line.unitPrice)}</b></div>
      </div>
    {/each}
    {#if canEditItems}
      <button class="btn block" onclick={() => (pickProduct = true)}><Icon name="plus" size={20} /> Thêm sản phẩm</button>
    {/if}

    <!-- Ship, giảm giá, ghi chú -->
    <div class="section-title">Phí ship SPX · giảm giá · ghi chú</div>
    <div class="card">
      <div class="grid2">
        <label class="field"><span class="label">Phí ship SPX</span><MoneyInput bind:value={shippingFee} /></label>
        <label class="field"><span class="label">Giảm giá (cả đơn)</span><MoneyInput bind:value={discount} /></label>
      </div>
      {#if shippingFee > 0}
        <div class="field"><Seg bind:value={shippingPaidBy} options={SHIPPING_PAID_BY} />
          <p class="hint">{shippingPaidBy === 'customer' ? 'Cộng vào tổng tiền → thu trong COD.' : 'Không tính cho khách, trừ vào lời.'}</p>
        </div>
      {/if}
      {#if showExtra}
        <label class="field"><span class="label">Ngày đặt</span><DateField bind:value={orderDate} /></label>
        <label class="field"><span class="label">Lưu ý giao hàng (in trên vận đơn SPX)</span><input class="input" bind:value={shipNote} autocomplete="off" placeholder="Ví dụ: Gọi trước khi giao" /></label>
        <label class="field" style="margin-bottom:0"><span class="label">Ghi chú riêng</span><textarea class="input" bind:value={note} rows="2"></textarea></label>
      {:else}
        <button class="btn ghost block" style="margin-top:-4px" onclick={() => (showExtra = true)}>+ Ngày đặt, lưu ý giao hàng, ghi chú</button>
      {/if}
    </div>

    <!-- Tiền -->
    {#if !editId}
      <div class="section-title">Khách cọc / trả trước</div>
      <div class="card">
        <div class="field" style="margin-bottom:6px">
          <MoneyInput bind:value={payAmount} oninput={() => (payTouched = true)} aria-label="Số tiền khách đã trả" />
          <p class="hint">
            {#if payAmount === 0}Chưa cọc.{:else if payAmount >= totals.total}Khách trả đủ.{:else}Cọc {formatVnd(payAmount)}.{/if}
            {#if payTouched}<button type="button" class="btn ghost small" style="min-height:28px;padding:0 6px" onclick={() => (payTouched = false)}>Cọc mặc định ({formatVnd(defaultDeposit(lines, settings.value.depositPerItem))})</button>{/if}
          </p>
        </div>
        <button class="btn block" onclick={payFull} disabled={!totals.total}>Khách trả đủ</button>
      </div>
    {/if}

    <div class="section-title">Tổng</div>
    <div class="card">
      <div class="kv"><span>Tiền hàng ({totalQty} sp)</span><span class="num">{formatVnd(totals.subtotal)}</span></div>
      {#if discount}<div class="kv"><span>Giảm giá</span><span class="num">−{formatVnd(discount)}</span></div>{/if}
      {#if totals.shippingCharged}<div class="kv"><span>Phí ship</span><span class="num">{formatVnd(totals.shippingCharged)}</span></div>{/if}
      <div class="kv total"><span>Tổng tiền</span><span class="num">{formatVnd(totals.total)}</span></div>
      <div class="kv"><span>Đã trả</span><span class="num">{formatVnd(totals.paid)}</span></div>
      <div class="kv total"><span>COD cần thu</span><span class="num accent-text">{formatVnd(totals.cod)}</span></div>
    </div>
    <button class="btn block" style="margin-top:10px" onclick={copyConfirm} disabled={!lines.length}><Icon name="copy" size={20} /> Copy tin nhắn xác nhận</button>
    <div style="height:20px"></div>
  {/if}
</Page>

<div class="sticky-actions">
  <div class="inner">
    <div style="flex:1">
      <div class="small muted">COD cần thu</div>
      <div class="num" style="font-weight:750;font-size:19px">{formatVnd(totals.cod)}</div>
    </div>
    <button class="btn primary" style="flex:1.3" onclick={save} disabled={saving || !loaded}>
      <Icon name="check" size={20} /> {editId ? 'Lưu' : 'Tạo đơn'}
    </button>
  </div>
</div>

<CustomerPicker bind:open={pickCustomer} onpick={setCustomer} />
<ProductPicker bind:open={pickProduct} onpick={onPickProduct} title="Thêm sản phẩm" />

<style>
  .line-inputs {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-top: 10px;
  }
  .stock-toggle {
    margin-top: 8px;
    min-height: 40px;
    align-items: center;
  }
  .ship {
    margin-top: 8px;
  }
  .ship-view {
    all: unset;
    display: block;
    width: 100%;
    cursor: pointer;
    line-height: 1.45;
  }
</style>
