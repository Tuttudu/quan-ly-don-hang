<script>
  // Ô nhập tiền: tự thêm dấu chấm phân cách khi gõ, bàn phím số trên iPhone.
  import { groupDigits, parseMoney } from '../domain/format.js';
  let { value = $bindable(0), id, placeholder = '0', oninput = null, ...rest } = $props();

  let text = $state(value ? groupDigits(value) : '');

  // Khi giá trị đổi từ bên ngoài thì cập nhật chữ hiển thị
  $effect(() => {
    const v = value;
    if (parseMoney(text) !== v) text = v ? groupDigits(v) : '';
  });

  function handle(e) {
    const v = parseMoney(e.currentTarget.value);
    text = v ? groupDigits(v) : '';
    e.currentTarget.value = text;
    value = Math.max(0, v);
    oninput?.(value);
  }
</script>

<div class="money-wrap">
  <input {id} class="input money" type="text" inputmode="numeric" autocomplete="off" {placeholder} value={text} oninput={handle} {...rest} />
  <span class="unit">₫</span>
</div>

<style>
  .money-wrap {
    position: relative;
  }
  .money-wrap :global(.input) {
    padding-right: 32px;
  }
  .unit {
    position: absolute;
    right: 12px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--muted);
    pointer-events: none;
  }
</style>
