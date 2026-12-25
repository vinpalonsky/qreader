<script lang="ts">
  import { say } from "../engine/language";

  /** What happens to the things people check. Keep it true: privacy.spec.ts and online.spec.ts test these promises. */
</script>

<div>
  {#if __ONLINE__}
    <p class="note">{say("Our server visits the link for you, so your device doesn’t.")}</p>
    <details class="more">
      <summary>{say("Your privacy")}</summary>
      <ul>
        <li>{say("The camera is on only while you scan. QR codes and photos stay on your device.")}</li>
        <li>{say("To check a website, its link goes to our server, which visits it and then forgets it.")}</li>
        <li>{say("URLhaus, a public threat list, gets the full link. Google gets only a short fingerprint that many links share. The registry of the site’s name gets that name.")}</li>
        <li>{say("If a link seems to carry a personal code, we ask first.")}</li>
        <li>{say("“Look inside safely” opens the link in a remote browser at Cloudflare. It sends you a picture, and keeps neither the link nor the picture.")}</li>
        <li>{say("To prevent abuse, we count checks per network address for a minute. Looks are counted for a day with a scrambled code, which we then delete.")}</li>
        <li>{say("No cookies, ads or tracking.")}</li>
        <li>{say("If you choose a language, only your device remembers it.")}</li>
        <li>{say("Cloudflare hosts QReader, so it can see that you visited.")}</li>
      </ul>
      <p>{say("Google works to provide the most accurate and up-to-date information about unsafe web resources. However, Google cannot guarantee that its information is comprehensive and error-free: some risky sites may not be identified, and some safe sites may be identified in error.")}</p>
    </details>
  {:else}
    <p class="note">{say("The check runs on your device. We don’t open the link or send it anywhere.")}</p>
    <details class="more">
      <summary>{say("Your privacy")}</summary>
      <ul>
        <li>{say("Your links, QR codes and photos stay on your device. We never send or save them.")}</li>
        <li>{say("The camera is on only while you scan.")}</li>
        <li>{say("No cookies, ads or tracking.")}</li>
        <li>{say("If you choose a language, only your device remembers it.")}</li>
        <li>{say("GitHub hosts this page, so it can see that you visited, but not what you check.")}</li>
      </ul>
    </details>
  {/if}
</div>
