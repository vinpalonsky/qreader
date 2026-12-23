<script lang="ts">
  import { onMount } from "svelte";
  import { describeError, pickRearCamera } from "./camera";
  import { decodeImage, UnreadablePicture } from "./decode";
  import { startScanner, type ScannerHandle, type ScannerStatus } from "./scanner";

  interface Props {
    status: string;
    /** A new check begins, so the previous result no longer applies. */
    onbegin(): void;
    onfound(texts: string[]): void;
    log(message: string, detail?: string): void;
  }
  let { status = $bindable(), onbegin, onfound, log }: Props = $props();

  const MESSAGES: Record<ScannerStatus, string> = {
    starting: "Starting camera. Allow access if your browser asks.",
    looking: "Looking for a QR code...",
    denied: "Camera access is blocked. Allow it in your browser settings, or choose a photo.",
    "in-use": "Another app is using the camera. Close it and try again.",
    "no-camera": "No camera found. Paste a link or choose a photo.",
    failed: "The camera couldn't start. Try again, or choose a photo.",
    lost: "The camera turned off. Press Start to try again.",
    "reader-failed": "The QR reader didn't load. Check your connection and reload the page.",
  };

  let cameras = $state<{ id: string; name: string }[]>([]);
  let chosenCamera = $state("");
  let canScan = $state(true);
  let scanning = $state(false);
  let pasted = $state("");

  let video: HTMLVideoElement;
  let scanner: ScannerHandle | undefined;
  /** Goes up with every new check, so a slow photo can't replace a newer result. */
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
      cameras = devices.map((device, index) => ({
        id: device.deviceId,
        name: device.label || `Camera ${index + 1}`,
      }));
      if (!cameras.some((camera) => camera.id && camera.id === chosenCamera)) {
        chosenCamera = pickRearCamera(devices) || cameras[0]!.id;
      }
      if (!scanning) status = "Ready to scan.";
    } catch (error) {
      canScan = false;
      status = "This browser can't use the camera here. Paste a link or choose a photo.";
      log("Camera enumeration failed", describeError(error));
    }
  }

  function begin(): number {
    scanner?.stop();
    scanner = undefined;
    scanning = false;
    onbegin();
    return ++turn;
  }

  function found(texts: string[]) {
    status = texts.length > 1 ? `Found ${texts.length} QR codes.` : "QR code read.";
    onfound(texts);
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
        found(texts);
      },
      onLog: log,
    });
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
      return;
    }
    status = "Got it. See the result below.";
    onfound([pasted]);
  }

  async function checkPhoto(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Cleared so that choosing the same photo again still counts as a change.
    input.value = "";
    if (!file) return;

    const mine = begin();
    status = "Reading photo...";
    let texts: string[] = [];
    let problem = "No QR code found in that photo. Try a closer, sharper one.";
    try {
      texts = await decodeImage(file);
    } catch (error) {
      log("Photo failed", describeError(error));
      problem = error instanceof UnreadablePicture ? "That file can't be opened as a picture." : MESSAGES["reader-failed"];
    }
    if (mine !== turn) return;
    if (texts.length) found(texts);
    else status = problem;
  }

  onMount(findCameras);
</script>

<svelte:window onpagehide={stop} />

<section class="panel">
  <form class="paste" onsubmit={checkPasted}>
    <label for="paste">Paste a link</label>
    <input
      id="paste"
      type="text"
      inputmode="url"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      placeholder="example.com/page"
      bind:value={pasted}
    />
    <button type="submit">Check</button>
  </form>

  <label class="photo">
    Choose a photo
    <input class="visually-hidden" type="file" accept="image/*" onchange={checkPhoto} />
  </label>
</section>

<section class="panel">
  <div class="panel__controls">
    <label for="cameraSelect">Camera</label>
    <select id="cameraSelect" bind:value={chosenCamera} disabled={scanning}>
      {#each cameras as camera}
        <option value={camera.id}>{camera.name}</option>
      {/each}
    </select>
    <button type="button" disabled={scanning || !canScan} onclick={start}>Start</button>
    <button type="button" disabled={!scanning} onclick={stop}>Stop</button>
  </div>
  <div class="panel__status" id="status" role="status">{status}</div>
</section>

<section class="viewer">
  <!-- svelte-ignore a11y_media_has_caption -->
  <video bind:this={video} muted playsinline></video>
</section>
