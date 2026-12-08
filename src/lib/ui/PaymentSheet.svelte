<script>
  // Ghi tiền / sửa giao dịch tiền của một đơn.
  import Sheet from './Sheet.svelte';
  import MoneyInput from './MoneyInput.svelte';
  import DateField from './DateField.svelte';
  import Seg from './Seg.svelte';
  import { addPayment, updatePayment, deletePayment } from '../domain/orders.js';
  import { PAYMENT_KIND, PAYMENT_METHOD } from '../domain/labels.js';
  import { todayISO, formatVnd } from '../domain/format.js';
  import { toast, toastError, confirmDialog } from './feedback.svelte.js';

  /** payment: giao dịch cần sửa (null = ghi mới); suggest: số tiền gợi ý khi ghi mới */
  let { open = $bindable(false), orderId, payment = null, suggest = 0, defaultKind = 'payment' } = $props();

  let amount = $state(0);
  let kind = $state('payment');
  let method = $state('transfer');
  let date = $state(todayISO());
  let note = $state('');
  let busy = $state(false);

  $effect(() => {
    if (!open) return;
    if (payment) {
      amount = payment.amount;
      kind = payment.kind;
      method = payment.method;
      date = payment.date;
      note = payment.note || '';
    } else {
      amount = suggest > 0 ? suggest : 0;
      kind = defaultKind;
      method = 'transfer';
      date = todayISO();
      note = '';
    }
  });

  async function save() {
    busy = true;
    try {
      if (payment) await updatePayment(payment.id, { amount, kind, method, date, note });
      else await addPayment({ orderId, amount, kind, method, date, note });
      toast(payment ? 'Đã sửa giao dịch' : `Đã ghi ${PAYMENT_KIND[kind].toLowerCase()} ${formatVnd(amount)}`);
      open = false;
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: 'Xoá giao dịch này?', message: `${PAYMENT_KIND[payment.kind]} ${formatVnd(payment.amount)}`, confirmText: 'Xoá', danger: true }))) return;
    try {
      await deletePayment(payment.id);
      toast('Đã xoá giao dịch');
      open = false;
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Sheet bind:open title={payment ? 'Sửa giao dịch' : 'Ghi tiền'}>
  <div class="field"><Seg bind:value={kind} options={PAYMENT_KIND} /></div>
  <label class="field"><span class="label">Số tiền</span><MoneyInput bind:value={amount} /></label>
  <div class="field"><span class="label">Hình thức</span><Seg bind:value={method} options={PAYMENT_METHOD} /></div>
  <label class="field"><span class="label">Ngày</span><DateField bind:value={date} /></label>
  <label class="field"><span class="label">Ghi chú</span><input class="input" bind:value={note} autocomplete="off" /></label>
  {#snippet footer()}
    {#if payment}<button class="btn danger-outline" onclick={remove}>Xoá</button>{/if}
    <button class="btn primary" onclick={save} disabled={busy || amount <= 0}>Lưu</button>
  {/snippet}
</Sheet>
