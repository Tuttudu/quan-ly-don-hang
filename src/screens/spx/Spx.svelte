<script>
  // Gửi SPX: xuất Excel đúng mẫu import của SPX cho đơn "Đã có hàng"; đối soát COD cho đơn "Đã gửi SPX".
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { db } from '../../lib/db/db.js';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews, orderCode, setOrdersStatus, recordCod } from '../../lib/domain/orders.js';
  import { getSettings, DEFAULT_SETTINGS } from '../../lib/domain/settings.js';
  import { fullAddress } from '../../lib/domain/address.js';
  import { formatVnd, formatDate } from '../../lib/domain/format.js';
  import { buildSpxWorkbook, validateForSpx, spxFileName } from '../../lib/spx/export.js';
  import { loadSpxTemplate, XLSX_MIME } from '../../lib/spx/template.js';
  import { shareOrDownload } from '../../lib/domain/backup.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  let { query = {} } = $props();
  let tab = $state(query.tab === 'cod' ? 'cod' : 'send');

  const data = useLive(async () => ({
    views: await getOrderViews((o) => o.status === 'ready' || o.status === 'sent'),
    products: new Map((await db.products.toArray()).map((p) => [p.id, p])),
    settings: await getSettings(),
  }), { views: [], products: new Map(), settings: DEFAULT_SETTINGS });

  // Nạp sẵn file mẫu để lúc bấm nút có thể mở bảng Chia sẻ ngay (iPhone yêu cầu)
  let template = $state(null);
  let templateError = $state('');
  $effect(() => {
    loadSpxTemplate().then((b) => (template = b)).catch((e) => (templateError = e.message));
  });

  const ready = $derived(data.value.views.filter((v) => v.order.status === 'ready').sort((a, b) => a.order.id - b.order.id));
  const sent = $derived(data.value.views.filter((v) => v.order.status === 'sent').sort((a, b) => (a.order.sentDate || '').localeCompare(b.order.sentDate || '') || a.order.id - b.order.id));
  const errors = $derived(new Map(ready.map((v) => [v.order.id, validateForSpx(v, data.value.products)])));

  let pickSend = $state({});
  let pickCod = $state({});
  let seenSend = new Set();
  $effect(() => {
    for (const v of ready) {
      if (!seenSend.has(v.order.id)) {
        seenSend.add(v.order.id);
        pickSend[v.order.id] = !errors.get(v.order.id)?.length;
      }
    }
  });
  const chosenSend = $derived(ready.filter((v) => pickSend[v.order.id]));
  const chosenCod = $derived(sent.filter((v) => pickCod[v.order.id]));
  const codTotal = $derived(chosenCod.reduce((s, v) => s + v.totals.cod, 0));

  async function exportExcel() {
    const bad = chosenSend.filter((v) => errors.get(v.order.id).length);
    if (bad.length) return toastError(new Error(`${bad.length} đơn còn thiếu thông tin: ${bad.map((v) => orderCode(v.order.id)).join(', ')}. Sửa xong rồi xuất lại.`));
    if (!template) return toastError(new Error(templateError || 'Đang nạp file mẫu SPX, thử lại sau giây lát.'));
    let bytes;
    try {
      bytes = buildSpxWorkbook(template, chosenSend, { products: data.value.products, settings: data.value.settings });
    } catch (e) {
      return toastError(e);
    }
    const ids = chosenSend.map((v) => v.order.id);
    const res = await shareOrDownload(bytes, spxFileName(), XLSX_MIME);
    if (res === 'cancelled') return;
    toast(res === 'shared' ? 'Đã chia sẻ file Excel' : 'Đã tải file Excel xuống');
    const ok = await confirmDialog({ title: `Chuyển ${ids.length} đơn sang "Đã gửi SPX"?`, message: 'Bấm Đồng ý sau khi đã import file vào SPX (hoặc để sau, chuyển tay ở danh sách đơn).', confirmText: 'Đồng ý', cancelText: 'Để sau' });
    if (!ok) return;
    const r = await setOrdersStatus(ids, 'sent');
    pickSend = {};
    toast(`Đã chuyển ${r.changed} đơn sang "Đã gửi SPX"`);
  }

  async function confirmCod() {
    const ok = await confirmDialog({ title: `Ghi COD cho ${chosenCod.length} đơn?`, message: `Tổng ${formatVnd(codTotal)}. Mỗi đơn được ghi giao dịch COD đúng số còn lại rồi chuyển "Hoàn tất".`, confirmText: 'Ghi COD' });
    if (!ok) return;
    try {
      const n = await recordCod(chosenCod.map((v) => v.order.id));
      pickCod = {};
      toast(`Đã ghi COD · ${n} đơn hoàn tất`);
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title="Gửi SPX">
  <div class="seg" style="margin-bottom:12px">
    <button class:on={tab === 'send'} onclick={() => (tab = 'send')}>Xuất Excel ({ready.length})</button>
    <button class:on={tab === 'cod'} onclick={() => (tab = 'cod')}>Đối soát COD ({sent.length})</button>
  </div>

  {#if tab === 'send'}
    {#if ready.length}
      <p class="small muted" style="margin-top:0">Đơn "Đã có hàng". Tích đơn cần gửi rồi xuất file để import vào app SPX.</p>
      <div class="list">
        {#each ready as v (v.order.id)}
          {@const errs = errors.get(v.order.id)}
          <label class="row pick-row">
            <input type="checkbox" bind:checked={pickSend[v.order.id]} />
            <div class="row-main">
              <div class="hstack"><span class="row-title">{v.order.ship?.name || v.customer?.name}</span><span class="muted small">{orderCode(v.order.id)}</span></div>
              <div class="row-sub">{v.items.map((i) => `${i.productName} ×${i.qty}`).join(', ')}</div>
              <div class="row-sub">{fullAddress(v.order.ship)}</div>
              {#if errs.length}
                <div class="small danger-text">Thiếu: {errs.join('; ')} · <a href="#/orders/{v.order.id}/edit">sửa đơn</a></div>
              {/if}
            </div>
            <div class="row-end"><div class="small muted">COD</div><div class="num" style="font-weight:650">{formatVnd(v.totals.cod)}</div></div>
          </label>
        {/each}
      </div>
      <div class="pad-bottom"></div>
      <div class="select-bar">
        <div class="inner">
          <button class="btn primary" onclick={exportExcel} disabled={!chosenSend.length}><Icon name="excel" size={20} /> Xuất Excel SPX ({chosenSend.length} đơn)</button>
        </div>
      </div>
      {#if templateError}<div class="banner danger"><div class="b-main">{templateError}</div></div>{/if}
    {:else if data.loaded}
      <div class="empty"><div class="big">🚚</div>Chưa có đơn nào "Đã có hàng".</div>
    {/if}
  {:else}
    {#if sent.length}
      <p class="small muted" style="margin-top:0">Tích những đơn SPX đã trả tiền COD. Đơn khách không nhận: mở đơn → <b>Hàng hoàn</b>.</p>
      <div class="hstack small" style="margin:-2px 2px 8px">
        <button class="btn ghost small" onclick={() => (pickCod = Object.fromEntries(sent.map((v) => [v.order.id, true])))}>Chọn tất cả</button>
        {#if chosenCod.length}<button class="btn ghost small" onclick={() => (pickCod = {})}>Bỏ chọn</button>{/if}
      </div>
      <div class="list">
        {#each sent as v (v.order.id)}
          <label class="row pick-row">
            <input type="checkbox" bind:checked={pickCod[v.order.id]} />
            <div class="row-main">
              <div class="hstack"><span class="row-title">{v.order.ship?.name || v.customer?.name}</span><span class="muted small">{orderCode(v.order.id)}</span></div>
              <div class="row-sub">Gửi {formatDate(v.order.sentDate)}{v.order.trackingCode ? ` · ${v.order.trackingCode}` : ''}</div>
              <div class="row-sub"><a href="#/orders/{v.order.id}" onclick={(e) => { e.preventDefault(); navigate(`/orders/${v.order.id}`); }}>Mở đơn</a></div>
            </div>
            <div class="row-end"><div class="small muted">COD</div><div class="num" style="font-weight:650">{formatVnd(v.totals.cod)}</div></div>
          </label>
        {/each}
      </div>
      <div class="pad-bottom"></div>
      <div class="select-bar">
        <div class="inner">
          <button class="btn primary" onclick={confirmCod} disabled={!chosenCod.length}><Icon name="money" size={20} /> Đã nhận COD · {formatVnd(codTotal)}</button>
        </div>
      </div>
    {:else if data.loaded}
      <div class="empty"><div class="big">💵</div>Không có đơn nào đang chờ COD.</div>
    {/if}
  {/if}
</Page>
