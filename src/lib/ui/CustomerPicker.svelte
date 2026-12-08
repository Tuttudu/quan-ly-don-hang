<script>
  // Chọn khách: tìm theo tên/SĐT, hoặc thêm khách mới ngay tại chỗ.
  import Sheet from './Sheet.svelte';
  import SearchBox from './SearchBox.svelte';
  import Icon from './Icon.svelte';
  import { db } from '../db/db.js';
  import { useLive } from '../live.svelte.js';
  import { searchCustomers, saveCustomer } from '../domain/catalog.js';
  import { fullAddress } from '../domain/address.js';
  import { toastError } from './feedback.svelte.js';

  let { open = $bindable(false), onpick } = $props();
  let q = $state('');
  let adding = $state(false);
  let newName = $state('');
  let newPhone = $state('');

  const customers = useLive(() => db.customers.toArray(), []);
  const results = $derived(
    searchCustomers(customers.value, q)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 60),
  );

  function pick(c) {
    onpick(c);
    open = false;
    q = '';
  }

  function startAdd() {
    adding = true;
    // nếu ô tìm kiếm là số → điền SĐT, ngược lại điền tên
    if (/^[\d\s+]+$/.test(q.trim())) newPhone = q.trim();
    else newName = q.trim();
  }

  async function add() {
    try {
      const id = await saveCustomer({ name: newName, phone: newPhone });
      pick(await db.customers.get(id));
      adding = false;
      newName = newPhone = '';
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Sheet bind:open title="Chọn khách hàng" full onclose={() => (adding = false)}>
  {#if adding}
    <div class="card">
      <label class="field"><span class="label">Tên khách *</span>
        <!-- svelte-ignore a11y_autofocus -->
        <input class="input" bind:value={newName} autofocus autocomplete="off" />
      </label>
      <label class="field"><span class="label">Số điện thoại</span>
        <input class="input" bind:value={newPhone} inputmode="tel" autocomplete="off" />
      </label>
      <div class="btn-row">
        <button class="btn" onclick={() => (adding = false)}>Quay lại</button>
        <button class="btn primary" onclick={add} disabled={!newName.trim()}>Lưu & chọn</button>
      </div>
      <p class="muted small">Địa chỉ giao hàng nhập ngay trong đơn (sẽ lưu lại cho khách), hoặc bổ sung sau ở trang Khách.</p>
    </div>
  {:else}
    <SearchBox bind:value={q} placeholder="Tên hoặc số điện thoại" autofocus />
    <button class="btn block" style="margin-bottom:10px" onclick={startAdd}>
      <Icon name="plus" size={20} /> Thêm khách mới{q.trim() ? `: "${q.trim()}"` : ''}
    </button>
    {#if results.length}
      <div class="list">
        {#each results as c (c.id)}
          <button class="row" onclick={() => pick(c)}>
            <div class="row-main">
              <div class="row-title">{c.name}</div>
              {#if c.phone || c.province}<div class="row-sub">{[c.phone, fullAddress(c)].filter(Boolean).join(' · ')}</div>{/if}
            </div>
          </button>
        {/each}
      </div>
    {:else if customers.loaded}
      <div class="empty">Không tìm thấy khách nào.</div>
    {/if}
  {/if}
</Sheet>
