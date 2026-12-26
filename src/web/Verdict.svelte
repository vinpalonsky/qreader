<script lang="ts">
  import { onMount } from "svelte";
  import { say, type PlainText } from "../engine/language";
  import { carriesPersonalCode, judge, type OnlineAnswers } from "../engine/online";
  import { describeOther } from "../engine/other";
  import type { ParsedInput, Severity } from "../engine/types";
  import type { Check } from "../engine/verdict";
  import Address from "./Address.svelte";
  import { likelySituation } from "./after";
  import { askServer, lookInside } from "./ask-server";
  import Copy from "./Copy.svelte";
  import Guide from "./Guide.svelte";
  import Preview from "./Preview.svelte";
  import Sign, { type SignKind } from "./Sign.svelte";

  interface Props {
    input: ParsedInput;
    /** Checks a link found inside this code. */
    oncheck(link: string): void;
    onagain(): void;
  }
  let { input, oncheck, onagain }: Props = $props();

  /** Never changes: each check gets a new copy of this screen. */
  // svelte-ignore state_referenced_locally
  const link = input.kind === "link" ? input.url : undefined;
  let other = $derived(input.kind === "other" ? describeOther(input) : undefined);
  const isWebsite = /^https?:$/.test(link?.protocol ?? "");
  const isAlreadyDangerous = link ? judge(link).level === "dangerous" : false;
  // Visiting a dangerous link can't improve the verdict, and tells scammers that someone got it.
  const canCheckOnline = __ONLINE__ && isWebsite && !isAlreadyDangerous;

  let online = $state<"off" | "ask-first" | "checking" | "done">("off");
  let answers = $state.raw<OnlineAnswers>({});
  let isLooking = $state(false);
  const leaving = new AbortController();

  let verdict = $derived(link && judge(link, answers));
  let destination = $derived(answers.journey?.ending === "arrived" ? new URL(answers.journey.steps.at(-1)!) : undefined);
  let warnings = $derived(verdict?.findings.filter(({ severity }) => severity !== "info") ?? []);
  let facts = $derived(verdict?.findings.filter(({ severity }) => severity === "info") ?? []);
  let cleanLists = $derived.by(() => {
    const google = answers.threats?.google?.length === 0 && "Google Safe Browsing";
    const urlhaus = answers.threats?.urlhaus === "clear" && "URLhaus";
    return google && urlhaus ? say("{first} and {second}", { first: google, second: urlhaus }) : google || urlhaus;
  });
  // The green sign needs a complete check. Until then, a clean address only gets an information sign.
  let kind: SignKind = $derived(
    other?.level ?? (!verdict || (verdict.level === "clear" && verdict.notRun.length) ? "info" : verdict.level),
  );
  let canOpen = $derived(verdict?.level === "clear" && isWebsite && online !== "checking" && !isLooking);
  // There are only a few looks a day, so none for links that are already known to be dangerous.
  let canLook = $derived(online === "done" && (verdict?.level !== "dangerous" || Boolean(answers.sight)));

  async function checkOnline() {
    online = "checking";
    const all = await askServer(link!, leaving.signal);
    if (leaving.signal.aborted) return;
    answers = all;
    online = "done";
  }

  async function look() {
    isLooking = true;
    const all = await lookInside(link!, answers, leaving.signal);
    if (leaving.signal.aborted) return;
    answers = all;
    isLooking = false;
  }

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

  const NOT_RUN: Record<Check, { title: PlainText; detail: PlainText }> = {
    website: {
      title: "Website not checked",
      detail:
        __ONLINE__ && isAlreadyDangerous
          ? "The address is reason enough, so we didn’t contact the site."
          : "We only looked at the address, not at what the page does.",
    },
    redirects: { title: "Couldn’t follow the link", detail: "We don’t know for sure where it ends." },
    google: { title: "Google’s threat list not checked", detail: "It didn’t answer this time." },
    urlhaus: { title: "URLhaus threat list not checked", detail: "It didn’t answer this time." },
  };

  const ADVICE: Record<"dangerous" | "suspicious", PlainText> = {
    dangerous: "Don’t use this code.",
    suspicious: "Continue only if you trust who made this code.",
  };

  function introduce(label: string): string {
    if (label === "Broken link") return say("Part of the address is missing, so it can’t be checked.");
    if (!other?.action) return say("This isn’t a web link, so we can’t check it. Here’s what it says.");
    return other.level === "info" ? other.action : `${other.action} ${say(ADVICE[other.level])}`;
  }

  let heading: HTMLHeadingElement;
  onMount(() => {
    window.scrollTo(0, 0);
    heading.focus({ preventScroll: true });
    if (canCheckOnline) {
      if (carriesPersonalCode(link!)) online = "ask-first";
      else void checkOnline();
    }
    return () => leaving.abort();
  });
</script>

{#snippet row(kind: SignKind, title: string, detail: string, links: { text: string; href: string }[] = [])}
  <li>
    <Sign {kind} size={26} />
    <div>
      <strong>{title}</strong> <span>{detail}</span>
      {#each links as { text, href } (href)}
        <a {href} target="_blank" rel="noopener noreferrer">{text}</a>
      {/each}
    </div>
  </li>
{/snippet}

{#snippet original()}
  <p id="result" class="address__text address__text--plain" translate="no">{input.raw}</p>
  {#if input.raw.trim()}
    <Copy text={input.raw} label={say("Copy text")} style="button--text button--copy" />
  {/if}
{/snippet}

<svelte:head>
  <meta name="theme-color" content={BAR_COLOR[kind]} />
</svelte:head>

<main class="screen">
  <header class="board board--{kind}">
    <div class="board__inner answer">
      <Sign {kind} size={96} />
      <div>
        <h1 bind:this={heading} tabindex="-1">{verdict ? verdict.headline : input.kind === "other" ? say(input.label) : ""}</h1>
        <p>
          {#if verdict}
            {online === "checking" ? say("Checking the website…") : verdict.advice}
          {:else if input.kind === "other"}
            {introduce(input.label)}
          {/if}
        </p>
      </div>
    </div>
  </header>

  <div class="details">
    <div class="details__inner">
      {#if input.kind === "link"}
        <Address url={input.url} {destination} />
      {:else if other?.parts.length}
        <dl class="parts">
          {#each other.parts as { name, value } (name)}
            <div>
              <dt>{name}</dt>
              <dd translate="no">{value}</dd>
            </div>
          {/each}
        </dl>
      {:else}
        {@render original()}
      {/if}

      {#if other?.findings.length}
        <ul id="findings" class="findings">
          {#each other.findings as { id, severity, title, detail } (id)}
            {@render row(SIGN_FOR[severity], title, detail)}
          {/each}
        </ul>
      {/if}

      {#if other?.links.length}
        <section class="inside">
          <h2>{other.links.length > 1 ? say("Check the links inside") : say("Check the link inside")}</h2>
          <ul class="choices">
            {#each other.links as address (address)}
              <li><button type="button" translate="no" onclick={() => oncheck(address)}>{address}</button></li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if other?.parts.length}
        <details class="more">
          <summary>{say("Original text")}</summary>
          {@render original()}
        </details>
      {/if}

      {#if online === "ask-first"}
        <section class="once">
          <h2>{say("This link may work only once")}</h2>
          <p>{say("It seems to carry a personal code, such as for a password reset. Checking the website opens the link, which could use it up.")}</p>
          <button type="button" class="button button--quiet" onclick={checkOnline}>{say("Check the website anyway")}</button>
        </section>
      {/if}

      {#if verdict}
        <ul id="findings" class="findings">
          {#each warnings as { id, severity, title, detail, links } (id)}
            {@render row(SIGN_FOR[severity], title, detail, links)}
          {:else}
            {@render row("clear", say("Address looks normal"), say("No imitated brand or hidden destination found."))}
          {/each}
          {#if cleanLists}
            {@render row("clear", say("Not on the threat lists we asked"), `${cleanLists}.`)}
          {/if}
          {#each facts as { id, title, detail } (id)}
            {@render row("info", title, detail)}
          {/each}
          {#if online === "checking"}
            <li class="waiting">
              <Sign kind="info" size={26} />
              <div><strong>{say("Checking the website…")}</strong> <span>{say("Where it leads, its age and threat lists.")}</span></div>
            </li>
          {:else}
            {#each verdict.notRun as check (check)}
              {@render row("info", say(NOT_RUN[check].title), say(NOT_RUN[check].detail))}
            {/each}
          {/if}
        </ul>
        <p class="visually-hidden" role="status">{online === "done" && !isLooking ? say("Check finished: {verdict}", { verdict: verdict.headline }) : ""}</p>
      {/if}

      {#if canLook}
        <Preview sight={answers.sight} {isLooking} onlook={look} />
      {/if}

      <div class="actions">
        {#if canOpen && input.kind === "link"}
          <a class="button" href={input.url.href} target="_blank" rel="noopener noreferrer">{say("Open link")}</a>
        {/if}
        <button type="button" class={["button", { "button--quiet": canOpen }]} onclick={onagain}>{say("Check another")}</button>
        {#if kind === "dangerous" || kind === "suspicious"}
          <Guide label={link ? say("I already opened it") : say("I already used it")} likely={likelySituation(input)} />
        {/if}
      </div>
    </div>
  </div>
</main>
