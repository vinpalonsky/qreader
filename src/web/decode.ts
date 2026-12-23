import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import engineUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

// Without this, the library downloads its engine from an outside site.
prepareZXingModule({ overrides: { locateFile: () => engineUrl } });

/** Large phone photos are shrunk to this many pixels on their longest side. */
const LONGEST_SIDE = 3000;

export class UnreadablePicture extends Error {}

/** Every different QR code text in a camera frame or picture file. Runs on this device only. */
export async function decodeImage(source: ImageData | Blob): Promise<string[]> {
  const image = source instanceof Blob ? await pixelsOf(source) : source;
  const codes = await readBarcodes(image, { formats: ["QRCode", "MicroQRCode"], textMode: "Plain" });
  return [...new Set(codes.map((code) => code.text).filter(Boolean))];
}

/** Uses the browser's own picture support, so it covers every format the browser can show. */
async function pixelsOf(file: Blob): Promise<ImageData> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (cause) {
    throw new UnreadablePicture("The browser can't open this file as a picture", { cause });
  }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d")!;
  // See-through pictures would otherwise turn black and hide the code.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
