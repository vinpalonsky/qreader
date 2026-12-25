<script lang="ts">
  import { SITUATIONS, type Situation } from "./after";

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
    <h2 id="guide-title">What happened?</h2>
    <button type="button" class="button button--quiet" onclick={() => dialog.close()}>Close</button>
  </header>
  <div class="guide__body">
    <p>Acting quickly helps. Choose what fits, and start with the first step.</p>
    {#each SITUATIONS as { id, title, steps } (id)}
      <details name="situation" open={id === likely}>
        <summary>{title}</summary>
        <ol>
          {#each steps as [action, detail]}
            <li><strong>{action}</strong> {detail}</li>
          {/each}
        </ol>
      </details>
    {/each}
    <p>If it’s a work device or account, tell your IT team too.</p>
    <p>
      Based on advice from the
      <a href="https://www.ncsc.gov.uk/collection/phishing-scams" target="_blank" rel="noopener noreferrer">NCSC</a> and the
      <a href="https://consumer.ftc.gov/articles/what-do-if-you-were-scammed" target="_blank" rel="noopener noreferrer">FTC</a>,
      the cyber security and consumer agencies of the UK and US.
    </p>
  </div>
</dialog>
