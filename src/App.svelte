<script>
  import { route, match } from './lib/router.svelte.js';
  import { pwa, applyUpdate } from './lib/pwa.svelte.js';
  import BottomNav from './lib/ui/BottomNav.svelte';
  import Toasts from './lib/ui/Toasts.svelte';

  import OrderList from './screens/orders/OrderList.svelte';
  import OrderForm from './screens/orders/OrderForm.svelte';
  import OrderDetail from './screens/orders/OrderDetail.svelte';
  import Shipments from './screens/shipments/Shipments.svelte';
  import InventoryList from './screens/inventory/InventoryList.svelte';
  import InventoryProduct from './screens/inventory/InventoryProduct.svelte';
  import LotForm from './screens/inventory/LotForm.svelte';
  import CustomerList from './screens/customers/CustomerList.svelte';
  import CustomerDetail from './screens/customers/CustomerDetail.svelte';
  import CustomerForm from './screens/customers/CustomerForm.svelte';
  import BulkCollect from './screens/customers/BulkCollect.svelte';
  import More from './screens/more/More.svelte';
  import ProductList from './screens/more/ProductList.svelte';
  import ProductForm from './screens/more/ProductForm.svelte';
  import Unpaid from './screens/more/Unpaid.svelte';
  import Backup from './screens/more/Backup.svelte';
  import Settings from './screens/more/Settings.svelte';

  // Bảng định tuyến: [mẫu, component, có thanh điều hướng dưới không]
  const ROUTES = [
    ['/orders', OrderList, true],
    ['/orders/new', OrderForm, false],
    ['/orders/:id', OrderDetail, true],
    ['/orders/:id/edit', OrderForm, false],
    ['/shipments', Shipments, true],
    ['/inventory', InventoryList, true],
    ['/inventory/new-lot', LotForm, false],
    ['/inventory/lot/:lotId/edit', LotForm, false],
    ['/inventory/product/:id', InventoryProduct, true],
    ['/customers', CustomerList, true],
    ['/customers/new', CustomerForm, false],
    ['/customers/:id', CustomerDetail, true],
    ['/customers/:id/edit', CustomerForm, false],
    ['/customers/:id/collect', BulkCollect, false],
    ['/more', More, true],
    ['/products', ProductList, true],
    ['/products/new', ProductForm, false],
    ['/products/:id', ProductForm, false],
    ['/unpaid', Unpaid, true],
    ['/backup', Backup, true],
    ['/settings', Settings, true],
  ];

  const current = $derived.by(() => {
    for (const [pattern, component, nav] of ROUTES) {
      const params = match(pattern, route.path);
      if (params) return { component, nav, params };
    }
    return { component: OrderList, nav: true, params: {} };
  });
</script>

{#key route.path + '?' + JSON.stringify(route.query)}
  <current.component params={current.params} query={route.query} />
{/key}

{#if current.nav}
  <BottomNav />
{/if}

{#if pwa.needRefresh}
  <div class="update-bar">
    <span>Có phiên bản mới của app.</span>
    <button class="btn small primary" onclick={applyUpdate}>Cập nhật</button>
  </div>
{/if}

<Toasts />

<style>
  .update-bar {
    position: fixed;
    left: 12px;
    right: 12px;
    bottom: calc(var(--nav-h) + var(--safe-bottom) + 90px);
    z-index: 60;
    max-width: 520px;
    margin: 0 auto;
    background: #1d2420;
    color: #fff;
    border-radius: 14px;
    padding: 10px 10px 10px 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 600;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
  }
  .update-bar span {
    flex: 1;
  }
</style>
