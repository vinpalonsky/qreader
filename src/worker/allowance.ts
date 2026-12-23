import { DurableObject } from "cloudflare:workers";

/** 40 runs of up to 15 seconds are the free 10 minutes of remote browser a day. */
const RUNS_FOR_EVERYONE = 40;
const RUNS_PER_VISITOR = 3;

interface Book {
  /** Such as "2026-12-23", in universal time. */
  day: string;
  salt: string;
  total: number;
  /** Runs by scrambled visitor code. */
  visitors: Record<string, number>;
}

/** Counts sandbox runs. There is one of these for the whole world, so its limits are exact. */
export class SandboxAllowance extends DurableObject {
  take(visitor: string): Promise<"ok" | "visitor-used-up" | "all-used-up"> {
    // One at a time, so people asking together can't get more than the limit.
    return this.ctx.blockConcurrencyWhile(async () => {
      const day = new Date().toISOString().slice(0, 10);
      let book = await this.ctx.storage.get<Book>("book");
      if (book?.day !== day) {
        book = { day, salt: crypto.randomUUID(), total: 0, visitors: {} };
        await this.ctx.storage.setAlarm(new Date().setUTCHours(24, 0, 0, 0));
      }
      if (book.total >= RUNS_FOR_EVERYONE) return "all-used-up";

      const code = await scramble(book.salt + visitor);
      const runs = book.visitors[code] ?? 0;
      if (runs >= RUNS_PER_VISITOR) return "visitor-used-up";

      book.visitors[code] = runs + 1;
      book.total++;
      await this.ctx.storage.put("book", book);
      return "ok";
    });
  }

  /** Runs at midnight, so no visitor code outlives its day. */
  override async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

async function scramble(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new Uint8Array(hash).toHex();
}
