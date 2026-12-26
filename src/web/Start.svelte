<script lang="ts">
  import { onMount } from "svelte";
  import { language, say, type PlainText } from "../engine/language";
  import Guide from "./Guide.svelte";
  import Privacy from "./Privacy.svelte";
  import { describeError, pickRearCamera } from "./camera";
  import { decodeImage, UnreadablePicture } from "./decode";
  import { chooseLanguage } from "./language.svelte";
  import { startScanner, type ScannerHandle, type ScannerStatus } from "./scanner";

  interface Props {
    onfound(texts: string[]): void;
    log(message: string, detail?: string): void;
    logs: string[];
    /** Someone came back to check another link, so keyboard and screen reader users continue from here. */
    focusOnOpen: boolean;
  }
  let { onfound, log, logs, focusOnOpen }: Props = $props();

  const MESSAGES: Record<ScannerStatus, PlainText> = {
    starting: "Starting camera. Allow access if your browser asks.",
    looking: "Looking for a QR code…",
    denied: "Camera access is blocked. Allow it in your browser settings, or choose a photo.",
    "in-use": "Another app is using the camera. Close it and try again.",
    "no-camera": "No camera found. Paste a link or choose a photo.",
    failed: "The camera couldn’t start. Try again, or choose a photo.",
    lost: "The camera turned off. Scan again to continue.",
    "reader-failed": "The QR reader didn’t load. Check your connection and reload the page.",
  };

  let status = $state<PlainText>();
  let copyLabel = $state<PlainText>("Copy details");
  let cameras = $state<{ id: string; name: string }[]>([]);
  let chosenCamera = $state("");
  let canScan = $state(true);
  let scanning = $state(false);
  /** Only while a camera with a flashlight is on. */
  let turnFlashlight = $state.raw<(isOn: boolean) => Promise<void>>();
  let isLit = $state(false);
  let pasted = $state("");

  /** Each language is offered in its own words, for people who can't read the current one. */
  let other = $derived(language() === "en" ? ({ code: "es", name: "Español" } as const) : ({ code: "en", name: "English" } as const));

  let scanButton: HTMLButtonElement;
  let pasteBox: HTMLInputElement;
  let video: HTMLVideoElement;
  let scanner: ScannerHandle | undefined;
  /** Goes up with every new check, so a slow photo can’t replace a newer result. */
  let turn = 0;

  async function findCameras() {
    if (!window.isSecureContext) log("Insecure context", window.location.origin);
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
      log("Cameras detected", `${devices.length}`);
      if (!devices.length) {
        canScan = false;
        status = MESSAGES["no-camera"];
        return;
      }
      cameras = devices.map((device) => ({
        id: device.deviceId,
        name: device.label,
      }));
      if (!cameras.some((camera) => camera.id && camera.id === chosenCamera)) {
        chosenCamera = pickRearCamera(devices) || cameras[0]!.id;
      }
    } catch (error) {
      canScan = false;
      status = "This browser can’t use the camera here. Paste a link or choose a photo.";
      log("Camera enumeration failed", describeError(error));
    }
  }

  function begin(): number {
    scanner?.stop();
    scanner = undefined;
    scanning = false;
    turnFlashlight = undefined;
    isLit = false;
    return ++turn;
  }

  function start() {
    begin();
    scanning = true;
    scanner = startScanner(video, chosenCamera, {
      onStatus(next) {
        status = MESSAGES[next];
        scanning = next === "starting" || next === "looking";
        // Browsers only reveal camera names once access is allowed.
        if (next === "looking" && cameras.some((camera) => !camera.id)) void findCameras();
      },
      onCodes(texts) {
        scanning = false;
        onfound(texts);
      },
      onFlashlight(turn) {
        turnFlashlight = turn;
      },
      onLog: log,
    });
  }

  async function switchFlashlight() {
    const mine = turn;
    try {
      await turnFlashlight!(!isLit);
      if (mine === turn) isLit = !isLit;
    } catch (error) {
      log("Flashlight failed", describeError(error));
      if (mine !== turn) return;
      turnFlashlight = undefined;
      status = "The flashlight didn’t work. Still looking for a QR code…";
    }
  }

  function stop() {
    if (!scanning) return;
    scanner?.stop();
    scanning = false;
    status = "Stopped.";
  }

  function checkPasted(event: SubmitEvent) {
    event.preventDefault();
    begin();
    if (!pasted.trim()) {
      status = "Paste a link first.";
      pasteBox.focus();
      return;
    }
    onfound([pasted]);
  }

  async function checkPhoto(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Cleared so that choosing the same photo again still counts as a change.
    input.value = "";
    if (!file) return;

    const mine = begin();
    status = "Reading photo…";
    let texts: string[] = [];
    let problem: PlainText = "No QR code found in that photo. Try a closer, sharper one.";
    try {
      texts = await decodeImage(file);
    } catch (error) {
      log("Photo failed", describeError(error));
      problem = error instanceof UnreadablePicture ? "That file can’t be opened as a picture." : MESSAGES["reader-failed"];
    }
    if (mine !== turn) return;
    if (texts.length) onfound(texts);
    else status = problem;
  }

  async function copyLogs() {
    try {
      await navigator.clipboard.writeText(logs.join("\n"));
      copyLabel = "Copied";
    } catch {
      copyLabel = "Couldn’t copy. Select the text instead.";
    }
  }

  onMount(() => {
    void findCameras().then(() => {
      const nothingFocused = document.activeElement === document.body;
      if (focusOnOpen && nothingFocused) (canScan ? scanButton : pasteBox).focus();
    });
    return () => scanner?.stop();
  });
</script>

<svelte:window onpagehide={stop} />

{#snippet corner(place: string)}
  <svg class={["finder__corner", place]} viewBox="0 0 56 56" aria-hidden="true">
    <path d="M4 4h48v48H4z" fill="none" stroke="#fff" stroke-width="8" />
    <path d="M18 18h20v20H18z" fill="#fff" />
  </svg>
{/snippet}

<svelte:head>
  <meta name="theme-color" content="#0a4da6" />
</svelte:head>

<main class="screen">
  <div class="board board--info">
    <div class="board__inner">
      <div class="top">
        <p class="brand" translate="no">
          <svg width="24" height="24" viewBox="0 0 22 22" fill="none" stroke="#fff" stroke-width="3" aria-hidden="true">
            <path d="M2 2h7v7H2zM13 2h7v7h-7zM2 13h7v7H2z" />
            <path d="M13 16l3 4 5-8" stroke="var(--yellow)" />
          </svg>
          QReader
        </p>
        <button type="button" class="language" lang={other.code} translate="no" onclick={() => chooseLanguage(other.code)}>{other.name}</button>
      </div>
      <h1>{say("Check it before you open it")}</h1>

      <div class={["finder", { "finder--on": scanning }]}>
        <!-- svelte-ignore a11y_media_has_caption -->
        <video bind:this={video} muted playsinline aria-label={say("Camera view")}></video>
        {@render corner("")}
        {@render corner("finder__corner--right")}
        {@render corner("finder__corner--bottom")}
        <svg class="finder__corner finder__corner--open" viewBox="0 0 56 56" aria-hidden="true">
          <path d="M52 8v44H8" fill="none" stroke="var(--yellow)" stroke-width="8" />
        </svg>
        <button bind:this={scanButton} type="button" class="button button--sign" hidden={scanning} disabled={!canScan} onclick={start}>
          {say("Scan a QR code")}
        </button>
      </div>

      <p id="status" class="status" role="status">{status && say(status)}</p>
      <div class="camera">
        {#if scanning}
          <button type="button" class="button button--sign" onclick={stop}>{say("Stop")}</button>
          {#if turnFlashlight}
            <button type="button" class="button button--sign" onclick={switchFlashlight}>
              {isLit ? say("Turn off flashlight") : say("Turn on flashlight")}
            </button>
          {/if}
        {/if}
        {#if cameras.length > 1}
          <label for="camera">{say("Camera")}</label>
          <select id="camera" bind:value={chosenCamera} onchange={() => scanning && start()}>
            {#each cameras as camera, i}
              <option value={camera.id}>{camera.name || say("Camera {number}", { number: i + 1 })}</option>
            {/each}
          </select>
        {/if}
      </div>
    </div>
  </div>

  <div class="details">
    <div class="details__inner">
      <form class="paste" onsubmit={checkPasted}>
        <label for="paste">{say("Paste a link")}</label>
        <input
          bind:this={pasteBox}
          bind:value={pasted}
          id="paste"
          name="link"
          type="text"
          inputmode="url"
          enterkeyhint="go"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          placeholder="example.com/page…"
        />
        <button type="submit" class="button">{say("Check")}</button>
      </form>

      <label class="button button--quiet photo">
        {say("Choose a photo of a QR code")}
        <input class="visually-hidden" type="file" accept="image/*" onchange={checkPhoto} />
      </label>

      <Guide label={say("Already opened a bad link?")} />

      <Privacy />

      <details class="more trouble">
        <summary>{say("Camera trouble?")}</summary>
        <p>{say("These details can help find the cause. They never include your links.")}</p>
        <pre>{logs.join("\n")}</pre>
        <button type="button" class="button button--quiet" onclick={copyLogs}>{say(copyLabel)}</button>
      </details>
    </div>
  </div>
</main>
