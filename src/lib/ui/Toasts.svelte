<script>
  import { toasts, dialog, closeDialog } from './feedback.svelte.js';
</script>

<div class="toasts" aria-live="polite">
  {#each toasts.list as t (t.id)}
    <div class="toast" class:error={t.type === 'error'}>{t.message}</div>
  {/each}
</div>

{#if dialog.open}
  <div class="dlg-backdrop" role="presentation" onclick={() => closeDialog(false)}></div>
  <div class="dlg" role="alertdialog" aria-modal="true" aria-label={dialog.title}>
    <h2>{dialog.title}</h2>
    {#if dialog.message}<p>{dialog.message}</p>{/if}
    <div class="dlg-actions">
      <button class="btn" onclick={() => closeDialog(false)}>{dialog.cancelText}</button>
      <button class="btn {dialog.danger ? 'danger' : 'primary'}" onclick={() => closeDialog(true)}>{dialog.confirmText}</button>
    </div>
  </div>
{/if}

<style>
  .toasts {
    position: fixed;
    left: 0;
    right: 0;
    top: calc(var(--safe-top) + 10px);
    z-index: 300;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    pointer-events: none;
    padding: 0 16px;
  }
  .toast {
    background: #1d2420;
    color: #fff;
    padding: 12px 18px;
    border-radius: 12px;
    font-size: 15px;
    font-weight: 600;
    max-width: 520px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
    animation: drop 0.2s ease-out;
  }
  .toast.error {
    background: var(--danger);
  }
  .dlg-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(20, 24, 22, 0.45);
    z-index: 200;
  }
  .dlg {
    position: fixed;
    z-index: 201;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(92vw, 400px);
    background: var(--surface);
    border-radius: 18px;
    padding: 20px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3);
  }
  .dlg h2 {
    font-size: 18px;
    margin-bottom: 8px;
  }
  .dlg p {
    margin: 0 0 16px;
    color: var(--ink-2);
    white-space: pre-line;
  }
  .dlg-actions {
    display: flex;
    gap: 8px;
  }
  .dlg-actions .btn {
    flex: 1;
  }
  @keyframes drop {
    from {
      transform: translateY(-12px);
      opacity: 0;
    }
  }
</style>
