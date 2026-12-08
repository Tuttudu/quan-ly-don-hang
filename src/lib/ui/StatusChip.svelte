<script>
  import { ORDER_STATUS, CANCEL_REASON } from '../domain/labels.js';
  let { status, reason = null } = $props();
  const cls = { new: 's-new', purchased: 's-purchased', ready: 's-ready', sent: 's-sent', completed: 's-completed', cancelled: 's-cancelled' };
</script>

<span class="chip {cls[status] || ''}">{status === 'cancelled' && reason === 'returned' ? CANCEL_REASON.returned : ORDER_STATUS[status] || status}</span>
