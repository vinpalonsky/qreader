<script lang="ts">
  import { siteOf, takeApart } from "../engine/address";
  import { say } from "../engine/language";

  /** `destination` is where the link really ends, once we know. */
  let { url, destination }: { url: URL; destination?: URL | undefined } = $props();
  let parts = $derived(takeApart(url));
  let end = $derived(destination && siteOf(destination).site !== parts.site ? takeApart(destination) : undefined);
</script>

<div class="address">
  <p id="result" class="address__text" translate="no">{parts.before}<mark>{parts.site}</mark>{parts.after}</p>
  {#if end}
    <p class="address__label">{say("It sends you on to:")}</p>
    <p id="destination" class="address__text" translate="no">{end.before}<mark>{end.site}</mark>{end.after}</p>
  {:else if parts.site}
    <p>{say("This goes to")} <strong translate="no">{parts.site}</strong></p>
  {/if}
</div>
