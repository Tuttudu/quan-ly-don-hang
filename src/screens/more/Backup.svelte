<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Sheet from '../../lib/ui/Sheet.svelte';
  import { useLive } from '../../lib/live.svelte.js';
  import {
    exportBackup, serializeBackup, backupFileName, shareOrDownload, downloadText, markBackupDone,
    parseBackup, restoreBackup, undoLastRestore, getSafetySnapshotInfo, backupStatus,
  } from '../../lib/domain/backup.js';
  import { formatDateTime } from '../../lib/domain/format.js';
  import { toast, toastError, confirmDialog } from '../../lib/ui/feedback.svelte.js';

  // Chuẩn bị sẵn nội dung sao lưu để khi bấm nút, gọi chia sẻ NGAY (iOS yêu cầu)
  const prepared = useLive(async () => {
    const b = await exportBackup();
    return { text: serializeBackup(b), counts: { orders: b.data.orders.length, customers: b.data.customers.length, products: b.data.products.length } };
  }, null);
  const status = useLive(() => backupStatus(), null);
  const safety = useLive(() => getSafetySnapshotInfo(), null);

  let busy = $state(false);
  let fileInput;
  let pending = $state.raw(null); // { backup, summary } — raw: không bọc proxy, để ghi được vào IndexedDB
  let confirmOpen = $state(false);

  async function doShare() {
    if (!prepared.value) return;
    busy = true;
    try {
      const res = await shareOrDownload(prepared.value.text, backupFileName());
      if (res === 'cancelled') {
        toast('Đã huỷ chia sẻ. Có thể bấm "Tải file xuống" thay thế.', { type: 'error' });
      } else {
        await markBackupDone();
        toast(res === 'shared' ? 'Đã sao lưu' : 'Đã tải file sao lưu xuống');
      }
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
    }
  }

  async function doDownload() {
    if (!prepared.value) return;
    downloadText(prepared.value.text, backupFileName());
    await markBackupDone();
    toast('Đã tải file sao lưu xuống');
  }

  async function onFile(e) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      pending = parseBackup(await file.text());
      confirmOpen = true;
    } catch (err) {
      toastError(err);
    }
  }

  async function doRestore() {
    busy = true;
    try {
      await restoreBackup(pending.backup);
      confirmOpen = false;
      pending = null;
      toast('Đã khôi phục dữ liệu');
    } catch (e) {
      toastError(e);
    } finally {
      busy = false;
    }
  }

  async function doUndo() {
    const ok = await confirmDialog({
      title: 'Hoàn tác lần khôi phục?',
      message: 'Dữ liệu sẽ quay về đúng như trước lần khôi phục gần nhất. Mọi thay đổi sau lần khôi phục đó sẽ mất.',
      confirmText: 'Hoàn tác',
      danger: true,
    });
    if (!ok) return;
    try {
      await undoLastRestore();
      toast('Đã hoàn tác');
    } catch (e) {
      toastError(e);
    }
  }
</script>

<Page title="Sao lưu & khôi phục" back="/more">
  <div class="banner info">
    <div class="b-main">
      Dữ liệu chỉ nằm trên máy này. Hãy sao lưu thường xuyên (ít nhất mỗi tuần) và lưu file vào <b>Tệp → iCloud Drive</b> hoặc gửi qua Zalo cho chính mình.
    </div>
  </div>

  <div class="section-title">Sao lưu</div>
  <div class="card">
    <div class="kv"><span>Lần gần nhất</span><b class:danger-text={status.value?.overdue}>{status.value?.lastBackupAt ? formatDateTime(status.value.lastBackupAt) : 'Chưa có'}</b></div>
    {#if prepared.value}
      <div class="kv small"><span>Sẽ lưu</span><span>{prepared.value.counts.orders} đơn · {prepared.value.counts.customers} khách · {prepared.value.counts.products} sản phẩm</span></div>
    {/if}
    <div class="stack" style="margin-top:10px">
      <button class="btn primary block" onclick={doShare} disabled={busy || !prepared.value}><Icon name="share" size={20} /> Xuất sao lưu (Chia sẻ / Lưu vào Tệp)</button>
      <button class="btn block" onclick={doDownload} disabled={!prepared.value}><Icon name="save" size={20} /> Tải file xuống</button>
    </div>
    <p class="hint small muted" style="margin-bottom:0">Tên file: {backupFileName()}. Nếu bảng chia sẻ của iPhone bị lỗi, app tự chuyển sang tải file xuống.</p>
  </div>

  <div class="section-title">Khôi phục</div>
  <div class="card">
    <p style="margin-top:0">Chọn file sao lưu (.json). App sẽ hiện tóm tắt và hỏi lại trước khi <b>ghi đè toàn bộ</b> dữ liệu hiện tại.</p>
    <input bind:this={fileInput} type="file" accept=".json,application/json" onchange={onFile} hidden />
    <button class="btn block" onclick={() => fileInput.click()}>Chọn file sao lưu…</button>
    {#if safety.value}
      <div class="divider"></div>
      <p class="small muted" style="margin:0 0 8px">Có bản dữ liệu trước lần khôi phục lúc {formatDateTime(safety.value.takenAt)} ({safety.value.orders} đơn).</p>
      <button class="btn danger-outline block" onclick={doUndo}>Hoàn tác lần khôi phục gần nhất</button>
    {/if}
  </div>
</Page>

<Sheet bind:open={confirmOpen} title="Khôi phục từ file này?">
  {#if pending}
    <div class="card">
      <div class="kv"><span>Ngày sao lưu</span><b>{pending.summary.exportedAt ? formatDateTime(new Date(pending.summary.exportedAt).getTime()) : '?'}</b></div>
      <div class="kv"><span>Số đơn</span><b>{pending.summary.orders}</b></div>
      <div class="kv"><span>Số khách</span><b>{pending.summary.customers}</b></div>
      <div class="kv"><span>Số sản phẩm</span><b>{pending.summary.products}</b></div>
      <div class="kv"><span>Đợt mua · giao dịch</span><b>{pending.summary.batches} · {pending.summary.payments}</b></div>
    </div>
    <div class="banner danger"><div class="b-main"><b>Toàn bộ dữ liệu hiện tại sẽ bị thay thế</b> bằng dữ liệu trong file.{#if prepared.value}{' '}(Hiện có {prepared.value.counts.orders} đơn, {prepared.value.counts.customers} khách.){/if} App sẽ tự giữ một bản dữ liệu hiện tại để bạn có thể hoàn tác.</div></div>
  {/if}
  {#snippet footer()}
    <button class="btn" onclick={() => (confirmOpen = false)}>Huỷ</button>
    <button class="btn danger" onclick={doRestore} disabled={busy}>Ghi đè & khôi phục</button>
  {/snippet}
</Sheet>
