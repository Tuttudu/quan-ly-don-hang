<script>
  // Nút chọn một trong nhiều (segmented control). options: { mã: 'Nhãn' }
  let { value = $bindable(), options, onchange = null } = $props();
</script>

<div class="seg" role="radiogroup">
  {#each Object.entries(options) as [k, label] (k)}
    <button type="button" role="radio" aria-checked={value === k} class:on={value === k} onclick={() => { value = k; onchange?.(k); }}>{label}</button>
  {/each}
</div>
