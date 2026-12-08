<script>
  // Hạn sử dụng: chọn tháng/năm là đủ, ngày tự lấy cuối tháng. Có thể nhập ngày cụ thể nếu cần.
  import { endOfMonth } from '../domain/format.js';
  import DateField from './DateField.svelte';
  let { value = $bindable(null), id } = $props();

  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 9 }, (_, i) => thisYear - 1 + i);

  const init = value ? value.split('-').map(Number) : null;
  let month = $state(init ? String(init[1]) : '');
  let year = $state(init ? String(init[0]) : '');
  let exact = $state(!!(init && value !== endOfMonth(init[0], init[1])));
  let exactValue = $state(value || '');

  $effect(() => {
    if (exact) value = exactValue || null;
    else if (month && year) value = endOfMonth(Number(year), Number(month));
    else value = null;
  });
</script>

{#if exact}
  <DateField {id} bind:value={exactValue} required={false} />
{:else}
  <div class="my">
    <select {id} class="input" bind:value={month} aria-label="Tháng">
      <option value="">Tháng</option>
      {#each Array.from({ length: 12 }, (_, i) => i + 1) as m (m)}
        <option value={String(m)}>Tháng {m}</option>
      {/each}
    </select>
    <select class="input" bind:value={year} aria-label="Năm">
      <option value="">Năm</option>
      {#each years as y (y)}
        <option value={String(y)}>{y}</option>
      {/each}
    </select>
  </div>
{/if}
<div class="opts">
  <button type="button" class="btn ghost small" onclick={() => (exact = !exact)}>
    {exact ? 'Chỉ chọn tháng/năm' : 'Nhập ngày cụ thể'}
  </button>
  {#if value}
    <button type="button" class="btn ghost small" onclick={() => { month = ''; year = ''; exactValue = ''; }}>Xoá hạn dùng</button>
  {/if}
</div>

<style>
  .my {
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 8px;
  }
  .opts {
    display: flex;
    justify-content: space-between;
    margin: 2px -12px 0;
  }
</style>
