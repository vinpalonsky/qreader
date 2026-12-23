<script lang="ts">
  import { takeApart } from "../engine/address";

  let { url }: { url: URL } = $props();
  let parts = $derived(takeApart(url));
</script>

<div class="address">
  <p id="result" class="address__text" translate="no">{parts.before}<mark>{parts.site}</mark>{parts.after}</p>
  {#if parts.site}
    <p>This goes to <strong translate="no">{parts.site}</strong></p>
  {/if}
</div>
