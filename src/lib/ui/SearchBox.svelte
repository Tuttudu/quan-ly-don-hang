<script>
  import Icon from './Icon.svelte';
  let { value = $bindable(''), placeholder = 'Tìm kiếm', autofocus = false } = $props();
</script>

<div class="search">
  <Icon name="search" size={18} />
  <!-- svelte-ignore a11y_autofocus -->
  <input class="input" type="search" {placeholder} bind:value {autofocus} enterkeyhint="search" autocomplete="off" />
</div>
