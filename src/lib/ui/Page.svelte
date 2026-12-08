<script>
  import Icon from './Icon.svelte';
  import { goBack } from '../router.svelte.js';
  /** back: đường dẫn dự phòng khi không có lịch sử; bỏ trống = không có nút quay lại */
  let { title, back = null, noNav = false, actions, children } = $props();
</script>

<div class="page" class:no-nav={noNav}>
  <header class="page-header">
    {#if back}
      <button class="header-btn" onclick={() => goBack(back)} aria-label="Quay lại">
        <Icon name="back" size={26} />
      </button>
    {/if}
    <h1>{title}</h1>
    {#if actions}{@render actions()}{/if}
  </header>
  <div class="content">
    {@render children()}
  </div>
</div>
