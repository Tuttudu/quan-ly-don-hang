<script>
  import Page from '../../lib/ui/Page.svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { useLive } from '../../lib/live.svelte.js';
  import { getOrderViews } from '../../lib/domain/orders.js';
  import { unpaidDelivered } from '../../lib/domain/debt.js';
  import { backupStatus } from '../../lib/domain/backup.js';
  import { formatVnd, formatDateTime } from '../../lib/domain/format.js';
  import { navigate } from '../../lib/router.svelte.js';
  import { pwa } from '../../lib/pwa.svelte.js';

  const info = useLive(async () => {
    const list = unpaidDelivered(await getOrderViews());
    return { unpaidCount: list.length, unpaidTotal: list.reduce((s, v) => s + v.totals.remaining, 0), backup: await backupStatus() };
  }, null);

  const version = __APP_VERSION__;
</script>

<Page title="Thêm">
  <div class="list">
    <button class="row" onclick={() => navigate('/products')}>
      <Icon name="tag" /><div class="row-main"><div class="row-title">Sản phẩm</div></div><span class="chev"><Icon name="chev" /></span>
    </button>
    <button class="row" onclick={() => navigate('/unpaid')}>
      <Icon name="money" />
      <div class="row-main"><div class="row-title">Chưa thu tiền</div>
        {#if info.value?.unpaidCount}<div class="row-sub danger-text">{info.value.unpaidCount} đơn · {formatVnd(info.value.unpaidTotal)}</div>{/if}
      </div>
      <span class="chev"><Icon name="chev" /></span>
    </button>
    <div class="row" style="opacity:.5">
      <Icon name="chart" /><div class="row-main"><div class="row-title">Báo cáo</div><div class="row-sub">Sắp có ở giai đoạn 3</div></div>
    </div>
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
      <Icon name="settings" /><div class="row-main"><div class="row-title">Cài đặt</div></div><span class="chev"><Icon name="chev" /></span>
    </button>
  </div>
  <p class="small muted" style="text-align:center;line-height:1.6">
    Phiên bản {version}<br />
    {pwa.standalone ? 'Đang chạy như app đã cài' : 'Đang chạy trong trình duyệt'} ·
    {pwa.persisted === true ? 'Lưu trữ bền vững: đã bật' : pwa.persisted === false ? 'Lưu trữ bền vững: chưa được cấp' : 'Lưu trữ bền vững: không rõ'}
  </p>
</Page>
