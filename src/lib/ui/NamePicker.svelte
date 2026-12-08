<script>
  // Chọn một tên trong danh sách dài (tỉnh/thành, phường/xã), có ô tìm không dấu.
  import Sheet from './Sheet.svelte';
  import SearchBox from './SearchBox.svelte';
  import { searchNames } from '../domain/address.js';

  let { open = $bindable(false), title, items = [], value = '', onpick, strip = (x) => x } = $props();
  let q = $state('');
  const shown = $derived(searchNames(items, q, strip).slice(0, 300));

  function pick(n) {
    onpick(n);
    open = false;
    q = '';
  }
</script>

<Sheet bind:open {title} full onclose={() => (q = '')}>
  <SearchBox bind:value={q} placeholder="Gõ để tìm (không cần dấu)" autofocus />
  {#if shown.length}
    <div class="list">
      {#each shown as n (n)}
        <button class="row" class:on={n === value} onclick={() => pick(n)}>
          <div class="row-main"><div class="row-title">{n}</div></div>
          {#if n === value}<span class="ok-text">✓</span>{/if}
        </button>
      {/each}
    </div>
  {:else}
    <div class="empty">Không tìm thấy.</div>
  {/if}
</Sheet>

<style>
  .on .row-title {
    color: var(--primary);
  }
</style>
