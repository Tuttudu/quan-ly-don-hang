<script>
  import { ORDER_STATUS } from '../domain/labels.js';
  let { status } = $props();
  const cls = { new: 's-new', deposited: 's-new', purchased: 's-new', shipping: 's-new', arrived: 's-new', delivered: 's-delivered', completed: 's-completed', cancelled: 's-cancelled' };
</script>

<span class="chip {cls[status] || ''}">{ORDER_STATUS[status] || status}</span>
