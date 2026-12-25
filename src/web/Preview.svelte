<script lang="ts">
  import { siteOf } from "../engine/address";
  import { language, say, type PlainText } from "../engine/language";
  import type { Sight } from "../engine/online";

  let { sight, isLooking, onlook }: { sight?: Sight; isLooking: boolean; onlook(): void } = $props();

  const PROBLEMS: Record<Exclude<Sight["ending"], "seen">, PlainText> = {
    refused: "This link leads somewhere our remote browser may not go.",
    unreachable: "The remote browser couldn’t open the site.",
    "no-https": "The remote browser only opens pages with a protected connection (https). This one doesn’t have it.",
    failed: "The remote browser didn’t work this time.",
    busy: "The remote browser is busy. Try again in a minute.",
    "visitor-used-up": "You’ve used your 3 looks for today. You can look again tomorrow.",
    "all-used-up": "Today’s looks are used up. QReader is free, so it only has a few minutes of remote browser a day.",
  };

  let site = $derived(sight?.finalUrl ? siteOf(new URL(sight.finalUrl)).site : "");
  let problem = $derived(sight && sight.ending !== "seen" ? say(PROBLEMS[sight.ending]) : undefined);
  let canTry = $derived(!sight || sight.ending === "busy" || sight.ending === "failed");
  let until = $derived(
    typeof sight?.certificate === "object" ? new Date(sight.certificate.until).toLocaleDateString(language(), { dateStyle: "long", timeZone: "UTC" }) : "",
  );
</script>

<section class="look" aria-labelledby="look-title">
  <h2 id="look-title">{sight?.ending === "seen" ? say("What we saw inside") : say("Want to see the page first?")}</h2>

  {#if sight?.ending === "seen"}
    {#if sight.picture}
      <figure>
        <img src="data:image/jpeg;base64,{sight.picture}" width="390" height="700" alt={say("The page at {site}, as our remote browser saw it", { site })} />
        <figcaption>{say("This is only a picture of {site}. Nothing opened on your device.", { site })}</figcaption>
      </figure>
    {:else}
      <p>{say("There’s no picture, because the link didn’t end at a page that our remote browser could show.")}</p>
    {/if}
    {#if typeof sight.certificate === "object"}
      <p>{say("The connection is encrypted, with a valid certificate until {date}. Scam sites often have one too.", { date: until })}</p>
    {/if}
    <p>{say("Some scam sites hide from remote browsers, so a harmless picture doesn’t prove that it’s safe.")}</p>
  {:else}
    <p role="status">
      {#if isLooking}
        {say("Opening the page in a remote browser. This takes up to 20 seconds.")}
      {:else}
        {problem ?? say("A remote browser opens it far from your device and takes a picture. It never types or clicks.")}
      {/if}
    </p>
    {#if canTry}
      <button type="button" class="button button--quiet" disabled={isLooking} onclick={onlook}>
        {isLooking ? say("Looking inside…") : sight ? say("Try again") : say("Look inside safely")}
      </button>
    {/if}
  {/if}
</section>
