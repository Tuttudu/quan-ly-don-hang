<script>
  // Hộp thoại trượt từ dưới lên.
  import Icon from './Icon.svelte';
  let { open = $bindable(false), title = '', children, footer, onclose = null, full = false } = $props();

  function close() {
    open = false;
    onclose?.();
  }

  $effect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => (document.body.style.overflow = prev);
  });
</script>

{#if open}
  <div class="backdrop" onclick={close} role="presentation"></div>
  <div class="sheet" class:full role="dialog" aria-modal="true" aria-label={title}>
    <div class="sheet-head">
      <h2>{title}</h2>
      <button class="x" onclick={close} aria-label="Đóng"><Icon name="close" /></button>
    </div>
    <div class="sheet-body">
      {@render children()}
    </div>
    {#if footer}
      <div class="sheet-foot">{@render footer()}</div>
    {/if}
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(20, 24, 22, 0.42);
    z-index: 100;
    animation: fade 0.15s ease-out;
  }
  .sheet {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 101;
    max-width: 680px;
    margin: 0 auto;
    max-height: calc(100dvh - var(--safe-top) - 24px);
    background: var(--bg);
    border-radius: 18px 18px 0 0;
    display: flex;
    flex-direction: column;
    animation: up 0.2s ease-out;
  }
  .sheet.full {
    height: calc(100dvh - var(--safe-top) - 12px);
  }
  .sheet-head {
    display: flex;
    align-items: center;
    padding: 14px 8px 8px 18px;
  }
  .sheet-head h2 {
    flex: 1;
    font-size: 18px;
  }
  .x {
    width: 44px;
    height: 44px;
    border: 0;
    background: var(--surface-2);
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--ink-2);
  }
  .sheet-body {
    overflow-y: auto;
    padding: 8px calc(var(--safe-right) + 16px) 12px calc(var(--safe-left) + 16px);
    flex: 1;
    -webkit-overflow-scrolling: touch;
  }
  .sheet-foot {
    padding: 10px calc(var(--safe-right) + 16px) calc(var(--safe-bottom) + 12px) calc(var(--safe-left) + 16px);
    border-top: 1px solid var(--line);
    display: flex;
    gap: 8px;
  }
  .sheet-foot :global(.btn) {
    flex: 1;
  }
  @keyframes up {
    from {
      transform: translateY(40px);
      opacity: 0.4;
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
