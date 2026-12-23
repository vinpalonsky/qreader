import { readUpTo } from "./read";

const LARGEST_ANSWER = 512 * 1024;

/**
 * Asks a service for a JSON object. Services close idle connections, and a question sent at that
 * moment gets lost, so it is asked once more. Never use this to visit people's links: some work only once.
 */
export async function askJson(address: string, init: RequestInit, patience: number, fetch: typeof globalThis.fetch): Promise<object> {
  const signal = AbortSignal.timeout(patience);
  const ask = () => fetch(address, { ...init, signal });
  const response = await ask().catch((error: unknown) => {
    if (signal.aborted) throw error;
    return ask();
  });
  if (!response.ok) throw new Error(`Answered ${response.status}`);
  const content: unknown = JSON.parse((await readUpTo(response.body, LARGEST_ANSWER)) ?? "");
  if (typeof content !== "object" || !content) throw new Error("Not an object");
  return content;
}
