/** The part of a WebSocket we use, so this also runs outside Cloudflare in the tests. */
export interface Wire {
  send(text: string): void;
  addEventListener(type: "message", listen: (event: { data: unknown }) => void): void;
  addEventListener(type: "close", listen: () => void): void;
}

export interface BrowserEvent {
  method: string;
  // The browser's own messages. Each use reads only the few fields it needs.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  params: any;
  sessionId?: string;
}

export interface Devtools {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  send(method: string, params?: object, sessionId?: string): Promise<any>;
}

/** Speaks Chrome's own remote control language: https://chromedevtools.github.io/devtools-protocol/ */
export function openDevtools(wire: Wire, listen: (event: BrowserEvent) => void): Devtools {
  let last = 0;
  let isClosed = false;
  const waiting = new Map<number, { resolve(result: unknown): void; reject(error: Error): void }>();

  wire.addEventListener("message", ({ data }) => {
    const message = JSON.parse(String(data)) as BrowserEvent & { id?: number; result?: unknown; error?: { message: string } };
    if (message.id === undefined) return listen(message);
    const question = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) question?.reject(new Error(message.error.message));
    else question?.resolve(message.result);
  });
  wire.addEventListener("close", () => {
    isClosed = true;
    for (const { reject } of waiting.values()) reject(new Error("The browser is gone"));
    waiting.clear();
  });

  return {
    send(method, params = {}, sessionId) {
      const answer = new Promise((resolve, reject) => {
        if (isClosed) return reject(new Error("The browser is gone"));
        waiting.set(++last, { resolve, reject });
        wire.send(JSON.stringify({ id: last, method, params, sessionId }));
      });
      // Many answers don't matter, for example about a frame that is already gone.
      answer.catch(() => {});
      return answer;
    },
  };
}
