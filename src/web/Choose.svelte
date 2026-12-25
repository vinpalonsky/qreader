<script lang="ts">
  import { onMount } from "svelte";
  import { say } from "../engine/language";
  import Sign from "./Sign.svelte";

  interface Props {
    texts: string[];
    onchoose(text: string): void;
    onagain(): void;
  }
  let { texts, onchoose, onagain }: Props = $props();

  let heading: HTMLHeadingElement;
  onMount(() => heading.focus());
</script>

<svelte:head>
  <meta name="theme-color" content="#0a4da6" />
</svelte:head>

<main class="screen">
  <header class="board board--info">
    <div class="board__inner answer">
      <Sign kind="info" size={96} />
      <div>
        <h1 bind:this={heading} tabindex="-1">{say("Which one do you want to check?")}</h1>
        <p>{say("We found {count} QR codes.", { count: texts.length })}</p>
      </div>
    </div>
  </header>
  <div class="details">
    <div class="details__inner">
      <ul class="choices">
        {#each texts as text}
          <li><button type="button" translate="no" onclick={() => onchoose(text)}>{text}</button></li>
        {/each}
      </ul>
      <div class="actions">
        <button type="button" class="button button--quiet" onclick={onagain}>{say("Start over")}</button>
      </div>
    </div>
  </div>
</main>
