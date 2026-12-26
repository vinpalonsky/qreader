import type { Page } from "@playwright/test";
import { qrRows } from "./qr";

export interface FakeCameraOptions {
  /** Texts of the QR codes in view. An empty list shows a blank wall. */
  codes?: string[];
  /** Scribble over the middle of the code, so it is found but can't be read. */
  damaged?: boolean;
  cameras?: { deviceId: string; label: string }[];
  /** Error names thrown by successive camera requests. After the last one, the camera works. */
  failures?: string[];
  /** Keep throwing the last failure instead of recovering. */
  alwaysFail?: boolean;
  /** How long the camera takes to start, in milliseconds. */
  startDelay?: number;
  /** The camera has a flashlight, which may refuse to turn on. */
  flashlight?: "works" | "refuses";
}

/** Replaces the browser's camera with a drawing of QR codes. Call before opening the page. */
export async function fakeCamera(page: Page, options: FakeCameraOptions = {}): Promise<void> {
  const settings = {
    codes: await Promise.all((options.codes ?? ["https://example.com/hello"]).map(qrRows)),
    damaged: options.damaged ?? false,
    cameras: options.cameras ?? [{ deviceId: "cam-1", label: "Test camera" }],
    failures: options.failures ?? [],
    alwaysFail: options.alwaysFail ?? false,
    startDelay: options.startDelay ?? 0,
    flashlight: options.flashlight,
  };

  await page.addInitScript((s) => {
    const requests: MediaStreamConstraints[] = [];
    const tracks: MediaStreamTrack[] = [];
    const lights: boolean[] = [];
    Object.assign(window, { fakeCamera: { requests, tracks, lights } });

    const openCamera = async (constraints?: MediaStreamConstraints): Promise<MediaStream> => {
      const failure = s.failures[s.alwaysFail ? Math.min(requests.length, s.failures.length - 1) : requests.length];
      requests.push(constraints ?? {});
      if (s.startDelay) await new Promise((done) => setTimeout(done, s.startDelay));
      if (failure) throw new DOMException("Simulated camera failure", failure);

      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
      const context = canvas.getContext("2d")!;
      const draw = () => {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, 640, 480);
        context.fillStyle = "#000";
        const space = 640 / Math.max(1, s.codes.length);
        s.codes.forEach((rows, index) => {
          const cell = Math.floor(Math.min(space - 60, 420) / rows.length);
          const left = space * index + (space - cell * rows.length) / 2;
          rows.forEach((row, y) =>
            [...row].forEach((dark, x) => {
              if (dark === "1") context.fillRect(Math.round(left) + x * cell, 30 + y * cell, cell, cell);
            }),
          );
          if (s.damaged) {
            const third = Math.floor(rows.length / 3) * cell;
            context.fillRect(Math.round(left) + third, 30 + third, third * 1.4, third * 1.4);
          }
        });
      };
      draw();
      setInterval(draw, 50);
      const stream = canvas.captureStream(20);
      tracks.push(...stream.getTracks());
      if (s.flashlight) {
        const [track] = stream.getVideoTracks();
        track!.getCapabilities = () => ({ torch: true }) as MediaTrackCapabilities;
        track!.applyConstraints = async (wanted) => {
          if (s.flashlight === "refuses") throw new DOMException("Simulated flashlight failure", "OverconstrainedError");
          lights.push((wanted!.advanced![0] as { torch: boolean }).torch);
        };
      }
      return stream;
    };

    navigator.mediaDevices.getUserMedia = openCamera;
    navigator.mediaDevices.enumerateDevices = async () =>
      s.cameras.map((c) => ({ ...c, kind: "videoinput" as const, groupId: "", toJSON: () => c }));
  }, settings);
}

/** What the page asked of the camera and its flashlight, and whether each camera it opened is still on. */
export function cameraState(page: Page): Promise<{ requests: MediaStreamConstraints[]; tracks: string[]; lights: boolean[] }> {
  return page.evaluate(() => {
    const fake = (
      window as unknown as { fakeCamera: { requests: MediaStreamConstraints[]; tracks: MediaStreamTrack[]; lights: boolean[] } }
    ).fakeCamera;
    return { requests: fake.requests, tracks: fake.tracks.map((t) => t.readyState), lights: fake.lights };
  });
}
