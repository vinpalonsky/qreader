<script lang="ts">
  import { language, say } from "../engine/language";
  import { parseInput } from "../engine/parse";
  import type { ParsedInput } from "../engine/types";
  import Choose from "./Choose.svelte";
  import "./language.svelte";
  import Start from "./Start.svelte";
  import Verdict from "./Verdict.svelte";

  let checked = $state.raw<ParsedInput>();
  let choices = $state.raw<string[]>([]);
  let logs = $state<string[]>([]);
  let hasReturned = $state(false);

  $effect(() => {
    document.documentElement.lang = language();
  });

  function log(message: string, detail?: string) {
    logs.push(`[${new Date().toLocaleTimeString()}] ${message}${detail ? ` - ${detail}` : ""}`);
  }

  function found(texts: string[]) {
    // Lets the phone's Back gesture return to the start. The link itself never goes into the address or history.
    history.pushState({ away: true }, "");
    if (texts.length > 1) choices = texts;
    else checked = parseInput(texts[0]!);
  }

  function choose(text: string) {
    choices = [];
    checked = parseInput(text);
  }

  function showStart() {
    if (checked || choices.length) hasReturned = true;
    checked = undefined;
    choices = [];
  }

  function again() {
    if (history.state?.away) history.back();
    else showStart();
  }
</script>

<svelte:window onpopstate={showStart} />

<svelte:head>
  <title>{say("QReader: check a QR code or link before you open it")}</title>
</svelte:head>

{#if checked}
  {#key checked}
    <Verdict input={checked} oncheck={choose} onagain={again} />
  {/key}
{:else if choices.length}
  <Choose texts={choices} onchoose={choose} onagain={again} />
{:else}
  <Start onfound={found} {log} {logs} focusOnOpen={hasReturned} />
{/if}
