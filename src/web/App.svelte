<script lang="ts">
  import { BrowserQRCodeReader, NotFoundException, type Result } from "@zxing/library";
  import { onMount, tick } from "svelte";
  import { cameraAttempts, describeError, pickRearCamera } from "./camera";

  const reader = new BrowserQRCodeReader();

  let status = $state("Idle");
  let result = $state("");
  let logs = $state(["Ready."]);
  let cameras = $state<{ id: string; name: string }[]>([]);
  let chosenCamera = $state("");
  let canStart = $state(true);
  let scanning = $state(false);

  let video: HTMLVideoElement;
  let logBox: HTMLPreElement;
  let lastError = "";

  async function log(message: string, detail?: string) {
    const time = new Date().toLocaleTimeString();
    logs.push(`[${time}] ${message}${detail ? ` - ${detail}` : ""}`);
    await tick();
    logBox.scrollTop = logBox.scrollHeight;
  }

  async function findCameras() {
    log("ZXing initialized");
    if (!window.isSecureContext) log("Insecure context", window.location.origin);
    navigator.permissions
      ?.query({ name: "camera" as PermissionName })
      .then((permission) => log("Camera permission", permission.state))
      .catch((error) => log("Permission query failed", describeError(error)));

    try {
      const devices = await reader.getVideoInputDevices();
      if (!devices.length) {
        status = "No cameras found.";
        log("No cameras found");
        canStart = false;
        return;
      }

      cameras = devices.map((device, index) => ({
        id: device.deviceId || "",
        name: device.label || `Camera ${index + 1}`,
      }));
      const rear = pickRearCamera(devices);
      chosenCamera = rear || cameras[0]!.id;
      if (rear) log("Preferred camera", rear);
      log("Cameras detected", `${devices.length}`);
      const missingIds = cameras.filter((camera) => !camera.id).length;
      if (missingIds) log("DeviceId missing", `${missingIds}/${devices.length}`);
      status = "Ready to scan.";
    } catch (error) {
      status = "Unable to access cameras. Check permissions.";
      log("Camera enumeration failed", describeError(error));
    }
  }

  async function start() {
    status = "Starting camera...";
    scanning = true;
    lastError = "";
    log("Starting scan", `device=${chosenCamera || "default"}`);
    reader.reset();

    for (const attempt of cameraAttempts(chosenCamera)) {
      log("Trying constraints", attempt.label);
      try {
        await reader.decodeFromConstraints(attempt.constraints, video, onDecode);
        return;
      } catch (error) {
        log("Start failed", `${attempt.label} - ${describeError(error)}`);
        const name = (error as Error | undefined)?.name;
        if (name === "NotAllowedError") {
          status = "Camera permission denied.";
          break;
        }
        if (name === "NotReadableError") {
          status = "Camera is already in use.";
          break;
        }
      }
    }
    scanning = false;
  }

  function stop() {
    reader.reset();
    status = "Stopped.";
    log("Stopped scanning");
    scanning = false;
  }

  function onDecode(decoded: Result | null, error?: unknown) {
    const text = decoded?.getText();
    if (text && text !== result) {
      result = text;
      status = "QR detected.";
    }

    if (error && !(error instanceof NotFoundException)) {
      const detail = describeError(error);
      if (detail !== lastError) {
        lastError = detail;
        log("Scan error", detail);
      }
      status = "Scanner error. Try restarting.";
    }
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

  onMount(findCameras);
</script>

<svelte:window onbeforeunload={stop} />

<main class="app">
  <header class="app__header">
    <h1>QReader Mobile</h1>
    <p>Scan a QR code with your phone camera.</p>
  </header>

  <section class="panel">
    <div class="panel__controls">
      <label for="cameraSelect">Camera</label>
      <select id="cameraSelect" bind:value={chosenCamera}>
        {#each cameras as camera}
          <option value={camera.id}>{camera.name}</option>
        {/each}
      </select>
      <button type="button" disabled={scanning || !canStart} onclick={start}>Start</button>
      <button type="button" disabled={!scanning} onclick={stop}>Stop</button>
    </div>
    <div class="panel__status" id="status">{status}</div>
  </section>

  <section class="viewer">
    <!-- svelte-ignore a11y_media_has_caption -->
    <video bind:this={video} autoplay muted playsinline></video>
  </section>

  <section class="result">
    <h2>Last Result</h2>
    <pre id="result">{result || "No scan yet."}</pre>
  </section>

  <section class="logs">
    <div class="logs__header">
      <h2>Debug Log</h2>
      <button type="button" onclick={copyLogs}>Copy</button>
    </div>
    <pre bind:this={logBox}>{logs.join("\n")}</pre>
  </section>
</main>
