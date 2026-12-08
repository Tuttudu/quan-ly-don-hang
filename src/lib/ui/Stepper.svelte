<script>
  let { value = $bindable(1), min = 1, max = Infinity, onchange = null } = $props();
  function set(v) {
    const n = Math.floor(Number(v));
    value = Number.isFinite(n) ? Math.min(Math.max(n, min), max) : min;
    onchange?.(value);
  }
</script>

<div class="stepper">
  <button type="button" onclick={() => set(value - 1)} disabled={value <= min} aria-label="Giảm">−</button>
  <input type="text" inputmode="numeric" value={value} onchange={(e) => set(e.currentTarget.value)} aria-label="Số lượng" />
  <button type="button" onclick={() => set(value + 1)} disabled={value >= max} aria-label="Tăng">+</button>
</div>
