<script>
  import Page from '../../lib/ui/Page.svelte';
  import SearchBox from '../../lib/ui/SearchBox.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { searchCustomers } from '../../lib/domain/catalog.js';
  import { fullAddress } from '../../lib/domain/address.js';
  import { navigate } from '../../lib/router.svelte.js';

  let q = $state('');

  const data = useLive(async () => {
    const [customers, orders] = await Promise.all([db.customers.toArray(), db.orders.toArray()]);
    const count = new Map();
    for (const o of orders) count.set(o.customerId, (count.get(o.customerId) || 0) + 1);
    return { customers, count };
  }, { customers: [], count: new Map() });

  const shown = $derived(searchCustomers(data.value.customers, q).sort((a, b) => a.name.localeCompare(b.name, 'vi')));
</script>

<Page title="Khách hàng" back="/more">
  <SearchBox bind:value={q} placeholder="Tên, SĐT, địa chỉ" />
  {#if shown.length}
    <div class="list">
      {#each shown as c (c.id)}
        <button class="row" onclick={() => navigate(`/customers/${c.id}`)}>
          <div class="row-main">
            <div class="row-title">{c.name}</div>
            <div class="row-sub">{[c.phone, `${data.value.count.get(c.id) || 0} đơn`].filter(Boolean).join(' · ')}</div>
            {#if c.province}<div class="row-sub">{fullAddress(c)}</div>{:else}<div class="row-sub accent-text">Chưa có địa chỉ</div>{/if}
          </div>
          <span class="chev"><Icon name="chev" /></span>
        </button>
      {/each}
    </div>
  {:else if data.loaded}
    <div class="empty"><div class="big">👥</div>{data.value.customers.length ? 'Không tìm thấy khách.' : 'Chưa có khách nào. Bấm + để thêm.'}</div>
  {/if}
  <button class="fab" aria-label="Thêm khách" onclick={() => navigate('/customers/new')}>+</button>
</Page>
