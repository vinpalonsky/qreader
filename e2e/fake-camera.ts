import type { Page } from "@playwright/test";
import * as zxing from "@zxing/library";

export interface FakeCameraOptions {
  /** Text inside the QR code the camera sees. */
  text?: string;
  cameras?: { deviceId: string; label: string }[];
  /** Error names thrown by successive camera requests. After the last one, the camera works. */
  failures?: string[];
  /** Keep throwing the last failure instead of recovering. */
  alwaysFail?: boolean;
}

/** One string per row, "1" for a dark square. */
function qrRows(text: string): string[] {
  const matrix = new zxing.QRCodeWriter().encode(text, zxing.BarcodeFormat.QR_CODE, 0, 0, new Map());
  return Array.from({ length: matrix.getHeight() }, (_, y) =>
    Array.from({ length: matrix.getWidth() }, (_, x) => (matrix.get(x, y) ? "1" : "0")).join(""),
  );
}

/** Replaces the browser's camera with a drawing of a QR code. Call before opening the page. */
export async function fakeCamera(page: Page, options: FakeCameraOptions = {}): Promise<void> {
  const settings = {
    rows: qrRows(options.text ?? "https://example.com/hello"),
    cameras: options.cameras ?? [{ deviceId: "cam-1", label: "Test camera" }],
    failures: options.failures ?? [],
    alwaysFail: options.alwaysFail ?? false,
  };

  await page.addInitScript((s) => {
    const requests: MediaStreamConstraints[] = [];
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { fakeCamera: { requests, tracks } });

    const openCamera = async (constraints?: MediaStreamConstraints): Promise<MediaStream> => {
      const failure = s.failures[s.alwaysFail ? Math.min(requests.length, s.failures.length - 1) : requests.length];
      requests.push(constraints ?? {});
      if (failure) throw new DOMException("Simulated camera failure", failure);

      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
      const context = canvas.getContext("2d")!;
      const cell = Math.floor(440 / s.rows.length);
      const draw = () => {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, 640, 480);
        context.fillStyle = "#000";
        s.rows.forEach((row, y) =>
          [...row].forEach((dark, x) => {
            if (dark === "1") context.fillRect(100 + x * cell, 20 + y * cell, cell, cell);
          }),
        );
      };
      draw();
      setInterval(draw, 50);
      const stream = canvas.captureStream(20);
      tracks.push(...stream.getTracks());
      return stream;
    };

    navigator.mediaDevices.getUserMedia = openCamera;
    navigator.mediaDevices.enumerateDevices = async () =>
      s.cameras.map((c) => ({ ...c, kind: "videoinput" as const, groupId: "", toJSON: () => c }));
  }, settings);
}

/** What the page asked of the camera, and whether each camera it opened is still on. */
export function cameraState(page: Page): Promise<{ requests: MediaStreamConstraints[]; tracks: string[] }> {
  return page.evaluate(() => {
    const fake = (window as unknown as { fakeCamera: { requests: MediaStreamConstraints[]; tracks: MediaStreamTrack[] } })
      .fakeCamera;
    return { requests: fake.requests, tracks: fake.tracks.map((t) => t.readyState) };
  });
}
