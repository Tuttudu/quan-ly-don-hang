<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { db } from '../../lib/db/db.js';
  import { saveCustomer, deleteCustomer } from '../../lib/domain/catalog.js';
  import { navigate, goBack } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { params = {} } = $props();
  const id = params.id ? Number(params.id) : null;
  let c = $state({ name: '', phone: '', social: '', address: '', note: '' });
  let loaded = $state(!id);

  $effect(() => {
    if (id) db.customers.get(id).then((x) => { if (x) c = { ...x }; loaded = true; });
  });

  async function save() {
    try {
      const newId = await saveCustomer(c);
      toast('Đã lưu khách');
      if (id) goBack(`/customers/${id}`);
      else navigate(`/customers/${newId}`, { replace: true });
    } catch (e) {
      toastError(e);
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: `Xoá khách "${c.name}"?`, confirmText: 'Xoá', danger: true }))) return;
    try {
      await deleteCustomer(id);
      toast('Đã xoá khách');
      navigate('/customers', { replace: true });
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title={id ? 'Sửa khách' : 'Khách mới'} back={id ? `/customers/${id}` : '/customers'} noNav>
  {#if loaded}
    <div class="card" style="margin-top:4px">
      <label class="field"><span class="label">Tên khách *</span><input class="input" bind:value={c.name} autocomplete="off" /></label>
      <label class="field"><span class="label">Số điện thoại</span><input class="input" bind:value={c.phone} inputmode="tel" autocomplete="off" /></label>
      <label class="field"><span class="label">Link Facebook / Zalo</span><input class="input" bind:value={c.social} inputmode="url" autocapitalize="off" autocomplete="off" placeholder="https://facebook.com/... hoặc zalo.me/..." /></label>
      <label class="field"><span class="label">Địa chỉ</span><textarea class="input" bind:value={c.address} rows="2"></textarea></label>
      <label class="field" style="margin-bottom:0"><span class="label">Ghi chú</span><textarea class="input" bind:value={c.note} rows="2"></textarea></label>
    </div>
    {#if id}
      <button class="btn danger-outline block" onclick={remove}><Icon name="trash" size={20} /> Xoá khách</button>
      <p class="small muted">Chỉ xoá được khách chưa có đơn nào.</p>
    {/if}
  {/if}
</Page>

<div class="sticky-actions"><div class="inner"><button class="btn primary block" onclick={save}><Icon name="check" size={20} /> Lưu</button></div></div>
