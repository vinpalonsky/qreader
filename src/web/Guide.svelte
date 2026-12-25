<script lang="ts">
  import { language, say } from "../engine/language";
  import { HELP, SITUATIONS, type Situation } from "./after";

  interface Props {
    /** The text of the button that opens the guide. */
    label: string;
    /** Shows the steps for this situation at once. */
    likely?: Situation["id"];
  }
  let { label, likely }: Props = $props();

  let dialog: HTMLDialogElement;
</script>

<button type="button" class="button button--text" onclick={() => dialog.showModal()}>{label}</button>

<dialog bind:this={dialog} class="guide" aria-labelledby="guide-title">
  <header>
    <h2 id="guide-title">{say("What happened?")}</h2>
    <button type="button" class="button button--quiet" onclick={() => dialog.close()}>{say("Close")}</button>
  </header>
  <div class="guide__body">
    <p>{say("Acting quickly helps. Choose what fits, and start with the first step.")}</p>
    {#each SITUATIONS as { id, title, steps } (id)}
      <details name="situation" open={id === likely}>
        <summary>{say(title)}</summary>
        <ol>
          {#each steps as [action, detail]}
            <li><strong>{say(action)}</strong> {say(detail)}</li>
          {/each}
        </ol>
      </details>
    {/each}
    <p>{say("If it’s a work device or account, tell your IT team too.")}</p>
    <p>
      {say("Based on official advice. More help:")}
      {#each HELP[language()] as { name, href }, i (href)}
        {i ? ", " : ""}<a {href} target="_blank" rel="noopener noreferrer">{name}</a>
      {/each}
    </p>
  </div>
</dialog>
