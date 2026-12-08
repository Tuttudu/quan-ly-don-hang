<script>
  import Page from '../../lib/ui/Page.svelte';
  import SearchBox from '../../lib/ui/SearchBox.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews } from '../../lib/domain/orders.js';
  import { allCustomerBalances } from '../../lib/domain/debt.js';
  import { searchCustomers } from '../../lib/domain/catalog.js';
  import { formatVnd } from '../../lib/domain/format.js';
  import { navigate } from '../../lib/router.svelte.js';

  let q = $state('');
  let onlyDebt = $state(false);

  const data = useLive(async () => {
    const [customers, views] = await Promise.all([db.customers.toArray(), getOrderViews()]);
    return { customers, balances: allCustomerBalances(views) };
  }, { customers: [], balances: new Map() });

  const bal = (id) => data.value.balances.get(id) || { owed: 0, pending: 0, overpaid: 0, orderCount: 0 };

  const shown = $derived(
    searchCustomers(data.value.customers, q)
      .filter((c) => !onlyDebt || bal(c.id).owed > 0)
      .sort((a, b) => (onlyDebt ? bal(b.id).owed - bal(a.id).owed : a.name.localeCompare(b.name, 'vi'))),
  );
  const totalOwed = $derived([...data.value.balances.values()].reduce((s, b) => s + b.owed, 0));
</script>

<Page title="Khách hàng">
  <SearchBox bind:value={q} placeholder="Tên, SĐT, địa chỉ" />
  <div class="filters">
    <button class:on={!onlyDebt} onclick={() => (onlyDebt = false)}>Tất cả ({data.value.customers.length})</button>
    <button class:on={onlyDebt} onclick={() => (onlyDebt = true)}>Còn nợ · {formatVnd(totalOwed)}</button>
  </div>
  {#if shown.length}
    <div class="list">
      {#each shown as c (c.id)}
        {@const b = bal(c.id)}
        <button class="row" onclick={() => navigate(`/customers/${c.id}`)}>
          <div class="row-main">
            <div class="row-title">{c.name}</div>
            <div class="row-sub">{[c.phone, `${b.orderCount} đơn`].filter(Boolean).join(' · ')}</div>
          </div>
          <div class="row-end">
            {#if b.owed > 0}<div class="num danger-text" style="font-weight:650">Nợ {formatVnd(b.owed)}</div>{/if}
            {#if b.pending > 0}<div class="num small muted">Chưa giao {formatVnd(b.pending)}</div>{/if}
            {#if b.overpaid > 0}<div class="num small accent-text">Dư {formatVnd(b.overpaid)}</div>{/if}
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
