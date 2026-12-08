<script>
  // Hiển thị dd/mm/yyyy nhưng bấm vào mở bộ chọn ngày gốc của iPhone.
  import { formatDate } from '../domain/format.js';
  let { value = $bindable(''), id, required = true } = $props();
</script>

<div class="date-wrap">
  <div class="input shown" class:placeholder={!value}>{value ? formatDate(value) : 'dd/mm/yyyy'}</div>
  <input {id} type="date" bind:value {required} aria-label="Chọn ngày" />
</div>

<style>
  .date-wrap {
    position: relative;
  }
  .shown {
    display: flex;
    align-items: center;
    font-variant-numeric: tabular-nums;
  }
  .placeholder {
    color: var(--muted);
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    font-size: 17px;
    -webkit-appearance: none;
    appearance: none;
  }
</style>
