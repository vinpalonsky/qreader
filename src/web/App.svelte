<script lang="ts">
  import { tick } from "svelte";
  import { checkAddress } from "../engine/checks";
  import { parseInput } from "../engine/parse";
  import type { ParsedInput } from "../engine/types";
  import { describeError } from "./camera";
  import Start from "./Start.svelte";

  let status = $state("Idle");
  let checked = $state.raw<ParsedInput>();
  let findings = $derived(checked?.kind === "link" ? checkAddress(checked.url) : undefined);
  let choices = $state<string[]>([]);
  let logs = $state(["Ready."]);
  let logBox: HTMLPreElement;

  async function log(message: string, detail?: string) {
    const time = new Date().toLocaleTimeString();
    logs.push(`[${time}] ${message}${detail ? ` - ${detail}` : ""}`);
    await tick();
    logBox.scrollTop = logBox.scrollHeight;
  }

  function begin() {
    checked = undefined;
    choices = [];
  }

  function found(texts: string[]) {
    if (texts.length > 1) choices = texts;
    else check(texts[0]!);
  }

  function check(text: string) {
    choices = [];
    checked = parseInput(text);
  }

  async function copyLogs() {
    try {
      await navigator.clipboard.writeText(logs.join("\n"));
      status = "Log copied.";
    } catch (error) {
      status = "Unable to copy log.";
      log("Copy log failed", describeError(error));
    }
  }
</script>

<main class="app">
  <header class="app__header">
    <h1>QReader Mobile</h1>
    <p>Scan a QR code, paste a link or choose a photo.</p>
  </header>

  <Start bind:status onbegin={begin} onfound={found} {log} />

  {#if choices.length}
    <section class="panel choices">
      <h2>Which one do you want to check?</h2>
      {#each choices as text}
        <button type="button" onclick={() => check(text)}>{text}</button>
      {/each}
    </section>
  {/if}

  <section class="result">
    <h2>Result</h2>
    {#if checked}
      <p id="kind">{checked.kind === "link" ? "Link" : checked.label}</p>
    {/if}
    <pre id="result">{checked ? (checked.kind === "link" ? checked.url.href : checked.raw) : "Nothing checked yet."}</pre>
    {#if findings}
      <div id="findings">
        {#if findings.length}
          <ul>
            {#each findings as finding (finding.id)}
              <li><strong>{finding.title}</strong> <span>{finding.detail}</span></li>
            {/each}
          </ul>
        {:else}
          <p>Nothing suspicious in the address. We only checked the address, not the website itself.</p>
        {/if}
      </div>
    {/if}
  </section>

  <section class="logs">
    <div class="logs__header">
      <h2>Debug Log</h2>
      <button type="button" onclick={copyLogs}>Copy</button>
    </div>
    <pre bind:this={logBox}>{logs.join("\n")}</pre>
  </section>
</main>
