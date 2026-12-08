<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import DateField from '../../lib/ui/DateField.svelte';
  import MonthYearField from '../../lib/ui/MonthYearField.svelte';
  import Stepper from '../../lib/ui/Stepper.svelte';
  import ProductPicker from '../../lib/ui/ProductPicker.svelte';
  import { db } from '../../lib/db/db.js';
  import { addManualLot, updateLot } from '../../lib/domain/inventory.js';
  import { formatVnd, todayISO } from '../../lib/domain/format.js';
  import { navigate, goBack } from '../../lib/router.svelte.js';
  import { toast, toastError } from '../../lib/ui/feedback.svelte.js';

  let { params = {}, query = {} } = $props();
  const lotId = params.lotId ? Number(params.lotId) : null;

  let loaded = $state(!lotId);
  let product = $state(null);
  let qty = $state(1);
  let unitCost = $state(0);
  let receivedDate = $state(todayISO());
  let expiryDate = $state(null);
  let note = $state('');
  let lot = $state(null);
  let pick = $state(false);
  let saving = $state(false);
  let addAnother = $state(false);

  $effect(() => {
    (async () => {
      if (lotId) {
        lot = await db.stockLots.get(lotId);
        if (!lot) return navigate('/inventory', { replace: true });
        product = await db.products.get(lot.productId);
        unitCost = lot.unitCost;
        receivedDate = lot.receivedDate;
        expiryDate = lot.expiryDate;
        note = lot.note || '';
        loaded = true;
      } else if (query.product) {
        product = (await db.products.get(Number(query.product))) || null;
      }
    })();
  });

  async function save() {
    if (!product) return toastError(new Error('Vui lòng chọn sản phẩm.'));
    saving = true;
    try {
      if (lotId) {
        await updateLot(lotId, { unitCost, receivedDate, expiryDate, note });
        toast('Đã lưu lô');
        goBack(`/inventory/product/${product.id}`);
      } else {
        await addManualLot({ productId: product.id, qty, unitCost, receivedDate, expiryDate, note });
        toast(`Đã nhập ${qty} × ${product.name}`);
        if (addAnother) {
          product = null;
          qty = 1;
          unitCost = 0;
          expiryDate = null;
          note = '';
          window.scrollTo(0, 0);
        } else {
          navigate(`/inventory/product/${product.id}`, { replace: true });
        }
      }
    } catch (e) {
      toastError(e);
    } finally {
      saving = false;
    }
  }
</script>

<Page title={lotId ? 'Sửa lô hàng' : 'Nhập lô hàng'} back="/inventory" noNav>
  {#if loaded}
    <div class="section-title">Sản phẩm</div>
    {#if lotId}
      <div class="card"><b>{product?.name}</b>{#if product?.spec}<div class="small muted">{product.spec}</div>{/if}</div>
    {:else}
      <button class="list row" style="border:1px solid var(--line)" onclick={() => (pick = true)}>
        <div class="row-main">
          {#if product}
            <div class="row-title">{product.name}</div>
            <div class="row-sub">{product.spec || 'Bấm để đổi'}</div>
          {:else}
            <div class="row-title" style="color:var(--primary)">Chọn sản phẩm</div>
          {/if}
        </div>
        <span class="chev"><Icon name="chev" /></span>
      </button>
    {/if}

    <div class="card" style="margin-top:10px">
      {#if lotId}
        <div class="kv"><span>Số lượng còn / nhập</span><b class="num">{lot.qtyRemaining} / {lot.qtyIn}</b></div>
        <p class="hint small muted" style="margin:0 0 12px">Muốn đổi số lượng, dùng "Điều chỉnh SL" ở trang kho để có lịch sử.</p>
      {:else}
        <div class="field"><span class="label">Số lượng</span><Stepper bind:value={qty} min={1} max={99999} /></div>
      {/if}
      <label class="field"><span class="label">Giá vốn mỗi đơn vị</span><MoneyInput bind:value={unitCost} />
        {#if lotId && lot.qtyIn !== lot.qtyRemaining}<p class="hint">Đổi giá vốn sẽ cập nhật lại giá vốn & lời của các đơn đã bán từ lô này.</p>{/if}
      </label>
      {#if !lotId && qty > 1 && unitCost > 0}<p class="hint small muted" style="margin-top:-8px">Tổng giá trị lô: {formatVnd(qty * unitCost)}</p>{/if}
      <label class="field"><span class="label">Ngày vào kho</span><DateField bind:value={receivedDate} /></label>
      <div class="field"><span class="label">Hạn sử dụng (không bắt buộc)</span><MonthYearField bind:value={expiryDate} /></div>
      <label class="field" style="margin-bottom:0"><span class="label">Ghi chú</span><input class="input" bind:value={note} autocomplete="off" /></label>
    </div>
    {#if !lotId}
      <label class="hstack" style="padding:6px 4px;min-height:44px"><input type="checkbox" bind:checked={addAnother} style="width:22px;height:22px" /> Lưu xong nhập tiếp lô khác</label>
    {/if}
  {/if}
</Page>

<div class="sticky-actions">
  <div class="inner">
    <button class="btn primary block" onclick={save} disabled={saving || !product}><Icon name="check" size={20} /> {lotId ? 'Lưu' : 'Nhập kho'}</button>
  </div>
</div>

<ProductPicker bind:open={pick} onpick={(p) => (product = p)} />
