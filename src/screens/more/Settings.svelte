<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import MoneyInput from '../../lib/ui/MoneyInput.svelte';
  import Seg from '../../lib/ui/Seg.svelte';
  import { getSettings, saveSettings, normalizeSpx, SPX_PAY_METHODS } from '../../lib/domain/settings.js';
  import { SHIPPING_PAID_BY } from '../../lib/domain/labels.js';
  import { buildSpxWorkbook, sampleSpxData, spxFileName } from '../../lib/spx/export.js';
  import { loadSpxTemplate, XLSX_MIME } from '../../lib/spx/template.js';
  import { shareOrDownload } from '../../lib/domain/backup.js';
  import { toast, toastError } from '../../lib/ui/feedback.svelte.js';

  let s = $state(null);
  let template = $state(null);
  $effect(() => {
    getSettings().then((x) => (s = x));
    loadSpxTemplate().then((b) => (template = b)).catch(() => {});
  });

  const YN = { Y: 'Có (Y)', N: 'Không (N)' };
  const SPX_FIELDS = [
    ['partial', 'Giao hàng một phần', 'Bắt buộc. Nếu chọn Y, SPX yêu cầu COD = số lượng × giá tiền.'],
    ['allowTry', 'Cho phép thử hàng', 'Bắt buộc. Chọn Y thì "Cho xem hàng" cũng phải là Y.'],
    ['allowView', 'Cho xem hàng, không cho thử', 'Bắt buộc.'],
    ['rejectFee', 'Thu phí từ chối nhận hàng', 'Không bắt buộc.'],
    ['highValue', 'Bưu gửi giá trị cao', 'Không bắt buộc.'],
  ];

  // Luật của SPX: chọn thử hàng / giao một phần thì phải cho xem hàng
  $effect(() => {
    if (s && (s.spx.allowTry === 'Y' || s.spx.partial === 'Y') && s.spx.allowView !== 'Y') s.spx.allowView = 'Y';
  });

  function cleaned() {
    const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.round(Number(v)) : d);
    return {
      depositPerItem: n(s.depositPerItem, 100000),
      defaultExchangeRate: n(s.defaultExchangeRate, 25500) || 25500,
      packagingGrams: n(s.packagingGrams, 100),
      defaultShippingFee: n(s.defaultShippingFee, 0),
      defaultShippingPaidBy: s.defaultShippingPaidBy === 'me' ? 'me' : 'customer',
      backupReminderDays: n(s.backupReminderDays, 7) || 7,
      spx: normalizeSpx(s.spx),
    };
  }

  async function save() {
    try {
      await saveSettings(cleaned());
      toast('Đã lưu cài đặt');
    } catch (e) {
      toastError(e);
    }
  }

  async function testExport() {
    if (!template) return toastError(new Error('Đang nạp file mẫu SPX, thử lại sau giây lát.'));
    let bytes;
    try {
      const sample = sampleSpxData();
      bytes = buildSpxWorkbook(template, sample.views, { products: sample.products, settings: cleaned(), code: sample.code });
    } catch (e) {
      return toastError(e);
    }
    const res = await shareOrDownload(bytes, spxFileName(new Date(), '-THU'), XLSX_MIME);
    if (res !== 'cancelled') toast(res === 'shared' ? 'Đã chia sẻ file thử' : 'Đã tải file thử xuống');
  }
</script>

<Page title="Cài đặt" back="/more">
  {#if s}
    <div class="section-title">Lên đơn</div>
    <div class="card">
      <label class="field"><span class="label">Tiền cọc mỗi sản phẩm</span><MoneyInput bind:value={s.depositPerItem} /><p class="hint">Ô tiền cọc khi lên đơn tự điền = mức này × tổng số sản phẩm.</p></label>
      <label class="field"><span class="label">Phí ship SPX gợi ý</span><MoneyInput bind:value={s.defaultShippingFee} /></label>
      <div class="field" style="margin-bottom:0"><span class="label">Ai trả phí ship SPX (mặc định)</span><Seg bind:value={s.defaultShippingPaidBy} options={SHIPPING_PAID_BY} />
        <p class="hint">Khách trả: phí ship cộng vào tổng tiền và thu trong COD.</p></div>
    </div>

    <div class="section-title">Mua hàng</div>
    <div class="card">
      <label class="field" style="margin-bottom:0"><span class="label">Tỷ giá USD → VND mặc định</span><MoneyInput bind:value={s.defaultExchangeRate} />
        <p class="hint">Điền sẵn khi nhận hàng đợt mua; dùng tạm tính giá vốn khi đơn chưa có giá vốn thật.</p></label>
    </div>

    <div class="section-title">Xuất Excel SPX</div>
    <div class="card">
      <label class="field"><span class="label">Khối lượng bì đóng gói (gram)</span><input class="input money" type="text" inputmode="numeric" bind:value={s.packagingGrams} />
        <p class="hint">Cân nặng bưu gửi = tổng cân nặng sản phẩm + bì, đổi ra KG.</p></label>
      {#each SPX_FIELDS as [key, label, hint] (key)}
        <div class="field">
          <span class="label">{label}</span>
          <Seg bind:value={s.spx[key]} options={YN} />
          <p class="hint">{hint}</p>
        </div>
      {/each}
      <div class="field" style="margin-bottom:0">
        <span class="label">Hình thức thanh toán phí ship</span>
        <Seg bind:value={s.spx.payMethod} options={Object.fromEntries(SPX_PAY_METHODS.map((m) => [m, m]))} />
        <p class="hint">Bắt buộc. "Người gửi trả": SPX tính phí ship cho bạn; phí ship khách trả đã nằm trong COD.</p>
      </div>
    </div>
    <button class="btn block" style="margin-top:10px" onclick={testExport}><Icon name="excel" size={20} /> Xuất file thử (3 đơn giả)</button>
    <p class="small muted">File gồm: 1 đơn 1 sản phẩm, 1 đơn 2 sản phẩm, 1 đơn đã trả đủ (không thu COD) — mã đơn THU001…THU003, dùng cài đặt đang chọn ở trên. Dùng để import thử vào SPX, không cần dữ liệu thật.</p>

    <div class="section-title">Sao lưu</div>
    <div class="card">
      <label class="field" style="margin-bottom:0"><span class="label">Nhắc sao lưu sau (ngày)</span><input class="input money" type="text" inputmode="numeric" bind:value={s.backupReminderDays} /></label>
    </div>
    <div style="height:80px"></div>
  {/if}
</Page>

<div class="sticky-actions"><div class="inner"><button class="btn primary block" onclick={save} disabled={!s}><Icon name="check" size={20} /> Lưu cài đặt</button></div></div>
