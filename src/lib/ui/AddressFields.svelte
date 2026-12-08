<script>
  // Địa chỉ 2 cấp theo danh sách của SPX: Tỉnh/Thành → Phường/Xã, cộng số nhà/đường.
  import NamePicker from './NamePicker.svelte';
  import Icon from './Icon.svelte';
  import { PROVINCES, wardsOf, shortProvince, isValidAddress } from '../domain/address.js';

  let { value = $bindable() } = $props();
  let pickP = $state(false);
  let pickW = $state(false);

  const wardBad = $derived(!!value.ward && !!value.province && !isValidAddress(value.province, value.ward));

  function setProvince(p) {
    if (p !== value.province) value.ward = '';
    value.province = p;
  }
</script>

<label class="field"><span class="label">Số nhà, đường</span>
  <input class="input" bind:value={value.street} autocomplete="off" placeholder="Ví dụ: 12 Nguyễn Du" />
</label>
<div class="field">
  <span class="label">Tỉnh / Thành phố</span>
  <button type="button" class="input pick" onclick={() => (pickP = true)}>
    <span class:muted={!value.province}>{value.province || 'Chọn tỉnh/thành'}</span><Icon name="chev" size={18} />
  </button>
</div>
<div class="field">
  <span class="label">Phường / Xã</span>
  <button type="button" class="input pick" onclick={() => (pickW = true)} disabled={!value.province}>
    <span class:muted={!value.ward}>{value.ward || (value.province ? 'Chọn phường/xã' : 'Chọn tỉnh/thành trước')}</span><Icon name="chev" size={18} />
  </button>
  {#if wardBad}<p class="hint danger-text">"{value.ward}" không có trong danh sách của SPX — hãy chọn lại.</p>{/if}
</div>

<NamePicker bind:open={pickP} title="Tỉnh / Thành phố" items={PROVINCES} value={value.province} onpick={setProvince} strip={shortProvince} />
<NamePicker bind:open={pickW} title={value.province ? `Phường / Xã — ${shortProvince(value.province)}` : 'Phường / Xã'} items={wardsOf(value.province)} value={value.ward} onpick={(w) => (value.ward = w)} strip={(w) => w.replace(/^(Phường|Xã|Đặc khu)\s+/i, '')} />

<style>
  .pick {
    display: flex;
    align-items: center;
    justify-content: space-between;
    text-align: left;
    gap: 8px;
    color: var(--ink);
  }
  .pick:disabled {
    opacity: 0.55;
  }
</style>
