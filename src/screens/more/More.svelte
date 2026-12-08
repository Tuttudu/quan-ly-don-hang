<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { useLive } from '../../lib/live.svelte.js';
  import { backupStatus } from '../../lib/domain/backup.js';
  import { formatDateTime } from '../../lib/domain/format.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { pwa } from '../../lib/pwa.svelte.js';

  const info = useLive(async () => ({ backup: await backupStatus() }), null);
  const version = __APP_VERSION__;

  const ITEMS = [
    ['/customers', 'users', 'Khách hàng'],
    ['/products', 'tag', 'Sản phẩm'],
    ['/batches', 'cart', 'Đợt mua'],
    ['/reports', 'chart', 'Báo cáo lời lỗ'],
  ];
</script>

<Page title="Thêm">
  <div class="list">
    {#each ITEMS as [path, icon, label] (path)}
      <button class="row" onclick={() => navigate(path)}>
        <Icon name={icon} /><div class="row-main"><div class="row-title">{label}</div></div><span class="chev"><Icon name="chev" /></span>
      </button>
    {/each}
  </div>
  <div class="list">
    <button class="row" onclick={() => navigate('/backup')}>
      <Icon name="save" />
      <div class="row-main"><div class="row-title">Sao lưu & khôi phục</div>
        <div class="row-sub" class:danger-text={info.value?.backup?.overdue}>
          {info.value?.backup?.lastBackupAt ? `Lần gần nhất ${formatDateTime(info.value.backup.lastBackupAt)}` : 'Chưa sao lưu lần nào'}
        </div>
      </div>
      <span class="chev"><Icon name="chev" /></span>
    </button>
    <button class="row" onclick={() => navigate('/settings')}>
      <Icon name="settings" /><div class="row-main"><div class="row-title">Cài đặt</div><div class="row-sub">Mức cọc, tỷ giá, SPX</div></div><span class="chev"><Icon name="chev" /></span>
    </button>
  </div>
  <p class="small muted" style="text-align:center;line-height:1.6">
    Phiên bản {version}<br />
    {pwa.standalone ? 'Đang chạy như app đã cài' : 'Đang chạy trong trình duyệt'} ·
    {pwa.persisted === true ? 'Lưu trữ bền vững: đã bật' : pwa.persisted === false ? 'Lưu trữ bền vững: chưa được cấp' : 'Lưu trữ bền vững: không rõ'}
  </p>
</Page>
