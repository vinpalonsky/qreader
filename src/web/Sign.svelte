<script lang="ts" module>
  export type SignKind = "dangerous" | "suspicious" | "clear" | "info";
</script>

<script lang="ts">
  /** A road sign. Its shape carries the meaning, so color is never the only signal. */
  let { kind, size }: { kind: SignKind; size: number } = $props();
</script>

<svg class="sign" data-sign={kind} viewBox="0 0 84 84" width={size} height={size} aria-hidden="true">
  {#if kind === "dangerous"}
    <path d="M26 3h32l23 23v32L58 81H26L3 58V26z" fill="#fff" />
    <path d="M28.5 9h27L75 28.5v27L55.5 75h-27L9 55.5v-27z" fill="var(--red)" />
    <path d="M42 22v26M42 56v8" stroke="#fff" stroke-width="8" />
  {:else if kind === "suspicious"}
    <path d="M42 7l37 67H5z" fill="var(--asphalt)" stroke="var(--asphalt)" stroke-width="8" stroke-linejoin="round" />
    <path d="M42 16l29 54H13z" fill="var(--yellow)" />
    <path d="M42 33v19M42 58v7" stroke="var(--asphalt)" stroke-width="7" />
  {:else if kind === "clear"}
    <circle cx="42" cy="42" r="39" fill="#fff" />
    <circle cx="42" cy="42" r="33" fill="var(--green)" />
    <path d="M26 43l12 12 21-25" fill="none" stroke="#fff" stroke-width="8" />
  {:else}
    <rect x="4" y="4" width="76" height="76" rx="13" fill="#fff" />
    <rect x="10" y="10" width="64" height="64" rx="8" fill="var(--blue)" />
    <path d="M42 20v8M42 36v28" stroke="#fff" stroke-width="8" />
  {/if}
</svg>
