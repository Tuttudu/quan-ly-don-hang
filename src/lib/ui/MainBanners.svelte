<script>
  // Banner ở trang chính: nhắc sao lưu, hướng dẫn cài lên MH chính.
  import { pwa } from '../pwa.svelte.js';
  import { useLive } from '../live.svelte.js';
  import { backupStatus } from '../domain/backup.js';
  import { getSettings } from '../domain/settings.js';
  import { navigate } from '../router.svelte.js';
  import { formatDateTime } from '../domain/format.js';

  let hideInstall = $state(sessionStorage.getItem('hideInstall') === '1');

  const status = useLive(async () => {
    const s = await getSettings();
    return backupStatus(s.backupReminderDays);
  }, null);
</script>

{#if !pwa.standalone && !hideInstall}
  <div class="banner danger">
    <div class="b-main">
      <div class="b-title">Đang mở trong trình duyệt — dữ liệu có thể bị mất</div>
      {#if pwa.isIOS}
        Trên iPhone, hãy bấm nút <b>Chia sẻ</b> <span aria-hidden="true">⎋</span> của Safari → <b>Thêm vào MH chính</b>, rồi mở app từ biểu tượng trên màn hình chính.
        Dữ liệu ở tab Safari và trong app đã cài là <b>hai nơi riêng</b>, chỉ nhập dữ liệu trong app đã cài.
      {:else}
        Hãy cài app (Thêm vào màn hình chính / Cài đặt ứng dụng) để dùng offline và giữ dữ liệu an toàn hơn.
      {/if}
    </div>
    <button class="b-close" aria-label="Ẩn" onclick={() => { hideInstall = true; sessionStorage.setItem('hideInstall', '1'); }}>×</button>
  </div>
{/if}

{#if status.value?.overdue}
  <button class="banner warn" style="width:100%;text-align:left;font:inherit" onclick={() => navigate('/backup')}>
    <div class="b-main">
      <div class="b-title">Đã lâu chưa sao lưu</div>
      {#if status.value.lastBackupAt}
        Lần gần nhất: {formatDateTime(status.value.lastBackupAt)} ({status.value.daysSince} ngày trước).
      {:else}
        Bạn chưa sao lưu lần nào.
      {/if}
      Bấm để sao lưu ngay.
    </div>
  </button>
{/if}
