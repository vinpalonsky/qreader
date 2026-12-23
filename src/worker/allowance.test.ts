import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, test } from "vitest";

const open = (name: string) => exports.SandboxAllowance.getByName(name);

test("gives each visitor 3 runs a day", async () => {
  const allowance = open("visitor");
  for (let run = 1; run <= 3; run++) expect(await allowance.take("ana")).toBe("ok");
  expect(await allowance.take("ana")).toBe("visitor-used-up");
  expect(await allowance.take("luis")).toBe("ok");
});

test("never gives more than 40 runs a day, even when everyone asks at once", async () => {
  const allowance = open("everyone");
  const answers = await Promise.all(Array.from({ length: 120 }, (_, i) => allowance.take(`visitor ${i}`)));
  expect(answers.filter((answer) => answer === "ok")).toHaveLength(40);
  expect(answers.filter((answer) => answer === "all-used-up")).toHaveLength(80);
});

test("one visitor asking many times at once still gets 3", async () => {
  const allowance = open("burst");
  const answers = await Promise.all(Array.from({ length: 30 }, () => allowance.take("ana")));
  expect(answers.filter((answer) => answer === "ok")).toHaveLength(3);
});

test("starts again the next day", async () => {
  const allowance = open("tomorrow");
  for (let run = 0; run < 3; run++) await allowance.take("ana");
  await runInDurableObject(allowance, async (_, state) => {
    const book = (await state.storage.get<{ day: string }>("book"))!;
    await state.storage.put("book", { ...book, day: "2000-01-01" });
  });
  expect(await allowance.take("ana")).toBe("ok");
});

test("stores no network address, and forgets everything at midnight", async () => {
  const allowance = open("privacy");
  await allowance.take("203.0.113.7");
  await runInDurableObject(allowance, async (_, state) => {
    expect(JSON.stringify([...(await state.storage.list())])).not.toContain("203.0.113.7");
    const alarm = new Date((await state.storage.getAlarm())!);
    expect(alarm.toISOString()).toMatch(/T00:00:00.000Z$/);
    expect(alarm.getTime() - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });
  expect(await runDurableObjectAlarm(allowance)).toBe(true);
  await runInDurableObject(allowance, async (_, state) => expect((await state.storage.list()).size).toBe(0));
});
