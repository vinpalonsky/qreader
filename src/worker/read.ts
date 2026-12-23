/** The text of a request or answer, or nothing when it is larger than allowed. Stops reading at the limit. */
export async function readUpTo(body: ReadableStream<Uint8Array> | null, most: number): Promise<string | undefined> {
  if (!body) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for await (const chunk of body) {
    size += chunk.byteLength;
    if (size > most) return undefined;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
