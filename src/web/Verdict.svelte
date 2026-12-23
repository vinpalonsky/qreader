<script lang="ts">
  import { onMount } from "svelte";
  import { checkAddress } from "../engine/checks";
  import type { ParsedInput, Severity } from "../engine/types";
  import { decideVerdict } from "../engine/verdict";
  import Address from "./Address.svelte";
  import Sign, { type SignKind } from "./Sign.svelte";

  let { input, onagain }: { input: ParsedInput; onagain(): void } = $props();

  let verdict = $derived(input.kind === "link" ? decideVerdict(checkAddress(input.url), ["website"]) : undefined);
  // The green sign needs a complete check. Until then, a clean address only gets an information sign.
  let kind: SignKind = $derived(!verdict || (verdict.level === "clear" && verdict.notRun.length) ? "info" : verdict.level);
  let canOpen = $derived(verdict?.level === "clear" && input.kind === "link" && /^https?:$/.test(input.url.protocol));

  // The same colors as in theme.css.
  const BAR_COLOR: Record<SignKind, string> = {
    dangerous: "#b8202a",
    suspicious: "#ffc20e",
    clear: "#00713d",
    info: "#0a4da6",
  };

  const SIGN_FOR: Record<Severity, SignKind> = {
    strong: "dangerous",
    medium: "suspicious",
    weak: "suspicious",
    info: "info",
  };

  const ABOUT_OTHERS: Record<string, string> = {
    "Broken link": "Part of the address is missing, so it can’t be checked.",
    "Text with several links": "Paste one link at a time to check it.",
  };

  let heading: HTMLHeadingElement;
  onMount(() => {
    window.scrollTo(0, 0);
    heading.focus({ preventScroll: true });
  });
</script>

<svelte:head>
  <meta name="theme-color" content={BAR_COLOR[kind]} />
</svelte:head>

<main class="screen">
  <header class="board board--{kind}">
    <div class="board__inner answer">
      <Sign {kind} size={96} />
      <div>
        <h1 bind:this={heading} tabindex="-1">{verdict ? verdict.headline : input.kind === "other" ? input.label : ""}</h1>
        <p>
          {#if verdict}
            {verdict.advice}
          {:else if input.kind === "other"}
            {ABOUT_OTHERS[input.label] ?? "This isn’t a web link, so we can’t check it. Here’s what it says."}
          {/if}
        </p>
      </div>
    </div>
  </header>

  <div class="details">
    <div class="details__inner">
      {#if input.kind === "link"}
        <Address url={input.url} />
      {:else}
        <p id="result" class="address__text address__text--plain" translate="no">{input.raw}</p>
      {/if}

      {#if verdict}
        <ul id="findings" class="findings">
          {#each verdict.findings as finding (finding.id)}
            <li>
              <Sign kind={SIGN_FOR[finding.severity]} size={26} />
              <div><strong>{finding.title}</strong> <span>{finding.detail}</span></div>
            </li>
          {:else}
            <li>
              <Sign kind="clear" size={26} />
              <div><strong>Address looks normal</strong> <span>No imitated brand or hidden destination found.</span></div>
            </li>
          {/each}
          {#if verdict.notRun.includes("website")}
            <li>
              <Sign kind="info" size={26} />
              <div><strong>Website not checked</strong> <span>We only looked at the address, not at what the page does.</span></div>
            </li>
          {/if}
        </ul>
      {/if}

      <div class="actions">
        {#if canOpen && input.kind === "link"}
          <a class="button" href={input.url.href} target="_blank" rel="noopener noreferrer">Open link</a>
        {/if}
        <button type="button" class={["button", { "button--quiet": canOpen }]} onclick={onagain}>Check another</button>
      </div>
    </div>
  </div>
</main>
