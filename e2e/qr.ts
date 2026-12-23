import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { prepareZXingModule, writeBarcode } from "zxing-wasm/writer";

const engine = readFileSync(new URL("../node_modules/zxing-wasm/dist/writer/zxing_writer.wasm", import.meta.url));
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(engine).buffer } });

/** A QR code as rows of "1" (dark) and "0" (light). */
export async function qrRows(text: string): Promise<string[]> {
  const { symbol, error } = await writeBarcode(text, { format: "QRCode" });
  if (error) throw new Error(error);
  return Array.from({ length: symbol.height }, (_, y) =>
    Array.from(symbol.data.slice(y * symbol.width, (y + 1) * symbol.width), (value) => (value ? "0" : "1")).join(""),
  );
}

/** A PNG showing the given QR codes side by side, or an empty picture when there are none. */
export async function photo(page: Page, texts: string[], size?: { width: number; height: number }) {
  const codes = await Promise.all(texts.map(qrRows));
  const data = await page.evaluate(({ all, size }) => {
    const canvas = document.createElement("canvas");
    canvas.width = size?.width ?? Math.max(1, all.length) * 400;
    canvas.height = size?.height ?? 400;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#000";
    all.forEach((rows, index) => {
      const cell = Math.floor(320 / rows.length);
      rows.forEach((row, y) =>
        [...row].forEach((dark, x) => {
          if (dark === "1") context.fillRect(index * 400 + 40 + x * cell, 40 + y * cell, cell, cell);
        }),
      );
    });
    return canvas.toDataURL("image/png").split(",")[1]!;
  }, { all: codes, size });
  return { name: "photo.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}
