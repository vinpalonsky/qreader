<script lang="ts">
  /** What happens to the things people check. Keep it true: privacy.spec.ts and online.spec.ts test these promises. */
</script>

<div>
  {#if __ONLINE__}
    <p class="note">Our server visits the link for you, so your device doesn’t.</p>
    <details class="more">
      <summary>Your privacy</summary>
      <ul>
        <li>The camera is on only while you scan. QR codes and photos stay on your device.</li>
        <li>To check a website, its link goes to our server, which visits it and then forgets it.</li>
        <li>
          URLhaus, a public threat list, gets the full link. Google gets only a short fingerprint that many links share. The
          registry of the site’s name gets that name.
        </li>
        <li>If a link seems to carry a personal code, we ask first.</li>
        <li>
          “Look inside safely” opens the link in a remote browser at Cloudflare. It sends you a picture, and keeps neither the
          link nor the picture.
        </li>
        <li>
          To prevent abuse, we count checks per network address for a minute. Looks are counted for a day with a scrambled code,
          which we then delete.
        </li>
        <li>No cookies, ads or tracking.</li>
        <li>Cloudflare hosts QReader, so it can see that you visited.</li>
      </ul>
      <p>
        Google works to provide the most accurate and up-to-date information about unsafe web resources. However, Google cannot
        guarantee that its information is comprehensive and error-free: some risky sites may not be identified, and some safe
        sites may be identified in error.
      </p>
    </details>
  {:else}
    <p class="note">The check runs on your device. We don’t open the link or send it anywhere.</p>
    <details class="more">
      <summary>Your privacy</summary>
      <ul>
        <li>Your links, QR codes and photos stay on your device. We never send or save them.</li>
        <li>The camera is on only while you scan.</li>
        <li>No cookies, ads or tracking.</li>
        <li>GitHub hosts this page, so it can see that you visited, but not what you check.</li>
      </ul>
    </details>
  {/if}
</div>
