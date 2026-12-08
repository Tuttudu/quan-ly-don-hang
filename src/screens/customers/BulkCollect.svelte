<script>
  // Thu nợ gộp: nhập một khoản tiền → xem trước số chia vào từng đơn → sửa tay nếu muốn → lưu.
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import DateField from '../../lib/ui/DateField.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import StatusChip from '../../lib/ui/StatusChip.svelte';
  import { db } from '../../lib/db/db.js';
  import { getOrderViews } from '../../lib/domain/orders.js';
  import { openOrdersForCustomer, planBulkPayment, applyBulkPayment } from '../../lib/domain/debt.js';
  import { formatVnd, formatDate, todayISO } from '../../lib/domain/format.js';
  import { PAYMENT_METHOD } from '../../lib/domain/labels.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { params } = $props();
  const customerId = Number(params.id);

  let customer = $state(null);
  let open = $state([]);
  let amount = $state(0);
  let method = $state('transfer');
  let date = $state(todayISO());
  let note = $state('');
  let rows = $state([]); // { orderId, remaining, amount, view }
  let manual = $state(false);
  let saving = $state(false);

  $effect(() => {
    (async () => {
      customer = await db.customers.get(customerId);
      open = openOrdersForCustomer(await getOrderViews(), customerId);
      rows = open.map((v) => ({ orderId: v.order.id, remaining: v.totals.remaining, amount: 0, view: v }));
    })();
  });

  const totalOpen = $derived(open.reduce((s, v) => s + v.totals.remaining, 0));
  const allocated = $derived(rows.reduce((s, r) => s + (r.amount || 0), 0));
  const overRows = $derived(rows.filter((r) => r.amount > r.remaining));

  // Tự chia lại khi đổi số tiền (cho tới khi người dùng sửa tay)
  function redistribute(v) {
    manual = false;
    const plan = planBulkPayment(open, v);
    rows = rows.map((r, i) => ({ ...r, amount: plan.allocations[i].amount }));
  }

  async function save() {
    if (overRows.length) return toastError(new Error(`Đơn #${overRows[0].orderId} chỉ còn nợ ${formatVnd(overRows[0].remaining)}.`));
    if (manual && allocated !== amount) {
      const ok = await confirmDialog({
        title: 'Số tiền chưa khớp',
        message: `Khách đưa ${formatVnd(amount)}, nhưng đang chia ${formatVnd(allocated)}.\nVẫn ghi ${formatVnd(allocated)}?`,
        confirmText: 'Ghi',
      });
      if (!ok) return;
    }
    saving = true;
    try {
      const n = await applyBulkPayment(customerId, rows, { date, method, note });
      toast(`Đã ghi ${formatVnd(allocated)} vào ${n} đơn`);
      navigate(`/customers/${customerId}`, { replace: true });
    } catch (e) {
      toastError(e);
    } finally {
      saving = false;
    }
  }
</script>

<Page title="Thu nợ gộp" back="/customers/{customerId}" noNav>
  {#if customer}
    <div class="card" style="margin-top:4px">
      <div class="kv"><span>Khách</span><b>{customer.name}</b></div>
      <div class="kv"><span>Tổng còn phải thu</span><b class="num">{formatVnd(totalOpen)}</b></div>
      <div class="divider"></div>
      <label class="field"><span class="label">Khách đưa</span><MoneyInput bind:value={amount} oninput={redistribute} /></label>
      <div class="btn-row" style="margin:-4px 0 12px">
        <button class="btn small" onclick={() => { amount = totalOpen; redistribute(totalOpen); }}>Trả hết {formatVnd(totalOpen)}</button>
      </div>
      <div class="field"><span class="label">Hình thức</span><Seg bind:value={method} options={PAYMENT_METHOD} /></div>
      <div class="grid2">
        <label class="field"><span class="label">Ngày</span><DateField bind:value={date} /></label>
        <label class="field"><span class="label">Ghi chú</span><input class="input" bind:value={note} placeholder="Thu nợ gộp" autocomplete="off" /></label>
      </div>
    </div>

    <div class="section-title"><span>Xem trước — chia vào từng đơn</span>{#if manual}<button class="btn ghost small" onclick={() => redistribute(amount)}>Chia lại tự động</button>{/if}</div>
    <p class="small muted" style="margin:-4px 4px 8px">Đơn đã giao trả trước (giao sớm nhất trước), rồi tới đơn chưa giao. Có thể sửa tay từng dòng.</p>
    <div class="list">
      {#each rows as r (r.orderId)}
        <div class="row" style="flex-wrap:wrap">
          <div class="row-main">
            <div class="hstack"><b>#{r.orderId}</b><StatusChip status={r.view.order.status} /></div>
            <div class="row-sub">{formatDate(r.view.order.deliveredAt || r.view.order.orderDate)} · còn nợ {formatVnd(r.remaining)}</div>
          </div>
          <div style="width:150px"><MoneyInput bind:value={r.amount} oninput={() => (manual = true)} aria-label="Số tiền cho đơn #{r.orderId}" /></div>
          {#if r.amount > r.remaining}<div class="small danger-text" style="width:100%">Vượt số nợ của đơn.</div>{/if}
        </div>
      {:else}
        <div class="row muted">Khách không còn nợ đơn nào.</div>
      {/each}
    </div>
    <div class="card">
      <div class="kv"><span>Tổng chia vào đơn</span><b class="num">{formatVnd(allocated)}</b></div>
      {#if amount > allocated}<div class="kv accent-text"><span>Thừa (chưa ghi)</span><b class="num">{formatVnd(amount - allocated)}</b></div>{/if}
      {#if amount > totalOpen}<p class="small accent-text" style="margin:4px 0 0">Khách đưa nhiều hơn tổng nợ. Phần thừa không được ghi.</p>{/if}
    </div>
  {/if}
</Page>

<div class="sticky-actions"><div class="inner">
  <button class="btn primary block" onclick={save} disabled={saving || allocated <= 0}><Icon name="check" size={20} /> Ghi {formatVnd(allocated)}</button>
</div></div>
