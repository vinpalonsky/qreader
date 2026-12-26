import { cameraAttempts, describeError, hasFlashlight, setFlashlight } from "./camera";
import { decodeImage } from "./decode";

export type ScannerStatus =
  | "starting"
  | "looking"
  | "denied"
  | "in-use"
  | "no-camera"
  | "failed"
  | "lost"
  | "reader-failed";

export interface ScannerEvents {
  onStatus(status: ScannerStatus): void;
  /** Called once with every code in view. The camera is already off by then. */
  onCodes(texts: string[]): void;
  /** Called when the camera that just started has a flashlight. It goes off with the camera. */
  onFlashlight(turn: (isOn: boolean) => Promise<void>): void;
  onLog(message: string, detail?: string): void;
}

export interface ScannerHandle {
  stop(): void;
}

const PAUSE_BETWEEN_LOOKS_MS = 100;

/** Problems that another way of asking for the camera won't solve. */
const FINAL_PROBLEMS: Record<string, ScannerStatus> = {
  NotAllowedError: "denied",
  NotReadableError: "in-use",
};

/** Turns the camera on and looks for QR codes until it finds one or is stopped. */
export function startScanner(video: HTMLVideoElement, chosenCamera: string, on: ScannerEvents): ScannerHandle {
  let stopped = false;
  let stream: MediaStream | undefined;

  function stop() {
    stopped = true;
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  }

  function giveUp(status: ScannerStatus) {
    if (stopped) return;
    stop();
    on.onStatus(status);
  }

  async function openCamera(): Promise<ScannerStatus | MediaStream> {
    let problem: ScannerStatus = "failed";
    for (const attempt of cameraAttempts(chosenCamera)) {
      if (stopped) break;
      on.onLog("Trying constraints", attempt.label);
      try {
        return await navigator.mediaDevices.getUserMedia(attempt.constraints);
      } catch (error) {
        on.onLog("Start failed", `${attempt.label} - ${describeError(error)}`);
        const name = (error as Error | undefined)?.name ?? "";
        if (FINAL_PROBLEMS[name]) return FINAL_PROBLEMS[name];
        problem = name === "NotFoundError" ? "no-camera" : "failed";
      }
    }
    return problem;
  }

  async function run() {
    on.onStatus("starting");
    const opened = await openCamera();
    if (typeof opened === "string") return giveUp(opened);

    stream = opened;
    // Stop was pressed while the browser was still opening the camera.
    if (stopped) return stop();
    stream.getVideoTracks()[0]?.addEventListener("ended", () => giveUp("lost"));

    try {
      video.srcObject = stream;
      await video.play();
    } catch (error) {
      on.onLog("Video failed", describeError(error));
      return giveUp("failed");
    }
    if (stopped) return;
    on.onStatus("looking");
    const [track] = stream.getVideoTracks();
    if (track && hasFlashlight(track)) on.onFlashlight((isOn) => setFlashlight(track, isOn));

    try {
      await look();
    } catch (error) {
      on.onLog("QR reader failed", describeError(error));
      giveUp("reader-failed");
    }
  }

  async function look() {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    while (!stopped) {
      if (video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0);
        const texts = await decodeImage(context.getImageData(0, 0, canvas.width, canvas.height));
        if (stopped) return;
        if (texts.length) {
          stop();
          return on.onCodes(texts);
        }
      }
      await new Promise((done) => setTimeout(done, PAUSE_BETWEEN_LOOKS_MS));
    }
  }

  void run();
  return { stop };
}
