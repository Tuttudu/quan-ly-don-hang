<script>
  import Page from '../../lib/ui/Page.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import { getSettings, saveSettings } from '../../lib/domain/settings.js';
  import { toast, toastError } from '../../lib/ui/feedback.svelte.js';

  let s = $state(null);
  $effect(() => {
    getSettings().then((x) => (s = x));
  });

  async function save() {
    try {
      const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : d);
      await saveSettings({
        defaultExchangeRate: n(s.defaultExchangeRate, 25500),
        shipPerKg: Math.max(0, Math.round(Number(s.shipPerKg) || 0)),
        staleDays: n(s.staleDays, 30),
        expiryWarnDays: n(s.expiryWarnDays, 90),
        defaultCarrier: String(s.defaultCarrier || '').trim() || 'Gia Phát',
      });
      toast('Đã lưu cài đặt');
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title="Cài đặt" back="/more">
  {#if s}
    <div class="section-title">Kho</div>
    <div class="card">
      <label class="field"><span class="label">Ngưỡng tồn lâu (ngày)</span><input class="input money" type="text" inputmode="numeric" bind:value={s.staleDays} /><p class="hint">Lô nằm kho lâu hơn số ngày này sẽ được làm nổi.</p></label>
      <label class="field" style="margin-bottom:0"><span class="label">Cảnh báo sắp hết hạn (ngày)</span><input class="input money" type="text" inputmode="numeric" bind:value={s.expiryWarnDays} /><p class="hint">Lô có hạn dùng còn ít hơn số ngày này sẽ được làm nổi.</p></label>
    </div>
    <div class="section-title">Mua hộ</div>
    <div class="card">
      <label class="field"><span class="label">Tỷ giá USD → VND mặc định</span><MoneyInput bind:value={s.defaultExchangeRate} /></label>
      <label class="field"><span class="label">Phí ship ước tính Mỹ → VN (VND/kg)</span><MoneyInput bind:value={s.shipPerKg} />
        <p class="hint">Giá vốn tạm tính của dòng mua hộ = giá mua USD × tỷ giá + cân nặng × phí ship/kg. Tỷ giá và phí ship được lưu cố định vào đơn lúc tạo.</p></label>
      <label class="field" style="margin-bottom:0"><span class="label">Đơn vị vận chuyển mặc định</span><input class="input" bind:value={s.defaultCarrier} autocomplete="off" /></label>
    </div>
    <button class="btn primary block" onclick={save}>Lưu cài đặt</button>
  {/if}
</Page>
