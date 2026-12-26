<script lang="ts">
  import { say, type PlainText } from "../engine/language";

  /** Copies `text` when pressed, and says whether it worked. */
  let { text, label, style }: { text: string; label: string; style: string } = $props();

  let answer = $state<PlainText>();

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      answer = "Copied";
    } catch {
      answer = "Couldn’t copy. Select the text instead.";
    }
  }
</script>

<button type="button" class={["button", style]} onclick={copy}><span aria-live="polite">{answer ? say(answer) : label}</span></button>
