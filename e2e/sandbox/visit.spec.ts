import { expect } from "@playwright/test";
import { test } from "./lab";

const page = (body: string, title = "A page") => `<!doctype html><title>${title}</title><body>${body}`;

test("sees an ordinary page: picture, title and address", async ({ lab }) => {
  lab.pages["shop.com/"] = page("<h1>Welcome</h1>", "Shop");
  const sight = await lab.visit("http://shop.com/");
  expect(sight).toMatchObject({ ending: "seen", finalUrl: "http://shop.com/", title: "Shop", asksFor: [] });
  expect(Buffer.from(sight.picture!, "base64").subarray(0, 3).toString("hex")).toBe("ffd8ff");
});

for (const [name, body, asksFor] of [
  ["a password", `<input type="password">`, ["password"]],
  ["a password in disguise", `<input type="text" placeholder="Contraseña">`, ["password"]],
  ["a card", `<input autocomplete="cc-number">`, ["card"]],
  ["a card without hints for the browser", `<label>Card number <input name="x1"></label>`, ["card"]],
  ["both", `<input type="password"><input name="cardNumber">`, ["password", "card"]],
  ["a password added by a script", `<script>setTimeout(() => (document.body.innerHTML = '<input type=password>'), 200)</script>`, ["password"]],
  ["a password inside a component", `<div id="a"></div><script>a.attachShadow({mode:"open"}).innerHTML='<input type=password>'</script>`, ["password"]],
  ["nothing: hidden field", `<input type="password" style="display:none">`, []],
  ["nothing: search and email", `<input type="search"><input type="email" placeholder="Email">`, []],
] as const) {
  test(`notices when a page asks for ${name}`, async ({ lab }) => {
    lab.pages["shop.com/"] = page(body);
    expect((await lab.visit("http://shop.com/")).asksFor).toEqual(asksFor);
  });
}

test("notices a card form from another site inside the page", async ({ lab }) => {
  lab.pages["shop.com/"] = page(`<iframe src="http://pay.org/form" width="300" height="200"></iframe>`);
  lab.pages["pay.org/form"] = page(`<input name="cardnumber">`);
  expect((await lab.visit("http://shop.com/")).asksFor).toEqual(["card"]);
});

test("a page can't fool the check by changing its own tools", async ({ lab }) => {
  lab.pages["shop.com/"] = page(
    `<input type="password"><script>document.querySelectorAll = () => []; Element.prototype.checkVisibility = () => false; Element.prototype.matches = () => false</script>`,
  );
  expect((await lab.visit("http://shop.com/")).asksFor).toEqual(["password"]);
});

test("follows a page that sends people on with a script", async ({ lab }) => {
  lab.pages["short.com/"] = page(`<script>setTimeout(() => (location = "http://scam.org/login"), 100)</script>`);
  lab.pages["scam.org/login"] = page(`<input type="password">`, "Log in");
  expect(await lab.visit("http://short.com/")).toMatchObject({ finalUrl: "http://scam.org/login", title: "Log in", asksFor: ["password"] });
});

for (const [name, address] of [
  ["a router", "http://192.168.1.1/reboot"],
  ["this computer", "http://localhost/admin"],
  ["cloud secrets", "http://169.254.169.254/latest/meta-data"],
  ["our own server", "http://qreader.example.com/api/look"],
] as const) {
  test(`never lets a page reach ${name}`, async ({ lab }) => {
    const other = address.replace("http://", "");
    lab.pages["evil.com/"] = page(`
      <img src="${address}?img"><iframe src="${address}?frame"></iframe><form id="f" method="post" target="x" action="${address}?form"></form><iframe name="x"></iframe>
      <script>fetch("${address}?fetch", { mode: "no-cors" }); navigator.sendBeacon("${address}?beacon"); f.submit(); window.open("${address}?popup");
      new Worker(URL.createObjectURL(new Blob(['fetch("${address}?worker", {mode: "no-cors"})'])));
      try { new WebSocket("ws://${other}?socket") } catch {}</script>`);
    lab.pages["evil.com/redirect"] = { status: 302, headers: { location: address } };
    await lab.visit("http://evil.com/");
    await lab.visit("http://evil.com/redirect");
    expect(lab.reached.filter((a) => !a.startsWith("evil.com/"))).toEqual([]);
  });
}

test("says when a script sends people into a private network", async ({ lab }) => {
  lab.pages["evil.com/"] = page(`<script>location = "http://192.168.1.1/"</script>`);
  const sight = await lab.visit("http://evil.com/");
  expect(sight).toMatchObject({ ending: "seen", refused: "not-public", finalUrl: "http://evil.com/" });
  // It would show the browser's own error page, not the site.
  expect(sight.picture).toBeUndefined();
});

test("frames, windows and workers can't get around the guard", async ({ lab }) => {
  lab.pages["evil.com/"] = page(`<iframe src="http://other.org/"></iframe><script>open("http://popup.org/"); navigator.serviceWorker?.register("/sw.js")</script>`);
  lab.pages["other.org/"] = page(`<script>fetch("http://10.0.0.1/a", { mode: "no-cors" }); open("http://10.0.0.1/b")</script>`);
  lab.pages["popup.org/"] = page(`<script>fetch("http://10.0.0.1/c", { mode: "no-cors" })</script>`);
  await lab.visit("http://evil.com/");
  expect(lab.reached).toContain("other.org/");
  expect(lab.reached.filter((a) => a.startsWith("10."))).toEqual([]);
});

test("reports a download without keeping the file", async ({ lab }) => {
  lab.pages["evil.com/get"] = { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename="Photo.JPG.apk"` }, body: "x".repeat(5000) };
  lab.pages["evil.com/"] = page(`<p>Update needed</p><script>location = "/get"</script>`);
  expect(await lab.visit("http://evil.com/get")).toMatchObject({ ending: "seen", file: "apk" });
  expect(await lab.visit("http://evil.com/")).toMatchObject({ ending: "seen", file: "apk", finalUrl: "http://evil.com/" });
});

test("doesn't claim that a site is unreachable when it answers with nothing", async ({ lab }) => {
  lab.pages["quiet.com/"] = { status: 204 };
  expect((await lab.visit("http://quiet.com/")).ending).toBe("failed");
});

test("pop-up messages can't block the visit", async ({ lab }) => {
  lab.pages["scare.com/"] = page(`<script>alert("Your phone has 13 viruses"); confirm("Call now?"); prompt("PIN?"); document.title = "after"</script>`);
  expect(await lab.visit("http://scare.com/")).toMatchObject({ ending: "seen", title: "after" });
});

for (const [name, body] of [
  ["never finishes", `<script>for (;;);</script>`],
  ["keeps reloading", `<script>setTimeout(() => location.reload(), 50)</script>`],
  ["asks for endless files", `<script>setInterval(() => { for (let i = 0; i < 50; i++) new Image().src = "/" + Math.random() }, 10)</script>`],
] as const) {
  test(`stops on time when a page ${name}`, async ({ lab }) => {
    lab.pages["stuck.com/"] = page(body);
    const started = Date.now();
    await lab.visit("http://stuck.com/", 3_000);
    expect(Date.now() - started).toBeLessThan(4_500);
    expect(lab.reached.length).toBeLessThan(320);
  });
}

test("notices a certificate that no browser trusts", async ({ lab }) => {
  lab.pages["fake.com/"] = page(`<input type="password">`);
  expect(await lab.visit("https://fake.com/")).toMatchObject({ ending: "unreachable", certificate: "invalid" });
  expect(lab.reached).not.toContain("fake.com/");
});

test("reports the page a script leads to, even when it can't be opened", async ({ lab }) => {
  lab.pages["short.com/"] = page(`<script>location = "https://fake.com/login"</script>`);
  const sight = await lab.visit("http://short.com/");
  expect(sight).toMatchObject({ ending: "seen", finalUrl: "https://fake.com/login", certificate: "invalid" });
  expect(sight.picture).toBeUndefined();
});

test("scripts can't open direct connections, which nobody could check", async ({ lab }) => {
  const connect = (from: string) => `try { new WebSocket("ws://192.168.1.1/${from}") } catch {}`;
  const nested = `new Worker(URL.createObjectURL(new Blob([${JSON.stringify(connect("nested"))}])))`;
  lab.pages["evil.com/"] = page(`<iframe src="http://other.org/"></iframe><iframe id="f"></iframe><script>
    ${connect("page")}
    try { new f.contentWindow.WebSocket("ws://192.168.1.1/empty-frame") } catch {}
    const late = document.body.appendChild(document.createElement("iframe"));
    try { new late.contentWindow.WebSocket("ws://192.168.1.1/new-frame") } catch {}
    new Worker("/worker.js");
  </script>`);
  lab.pages["evil.com/worker.js"] = { headers: { "content-type": "text/javascript" }, body: `${connect("worker")}; ${nested}` };
  lab.pages["other.org/"] = page(`<script>${connect("other-site-frame")}</script>`);
  await lab.visit("http://evil.com/");
  expect(lab.reached).toContain("evil.com/worker.js");
  expect(lab.reached.filter((a) => a.startsWith("192."))).toEqual([]);
});

test("guards what background scripts ask for", async ({ lab }) => {
  const js = (body: string) => ({ headers: { "content-type": "text/javascript" }, body });
  const ask = (from: string) => `fetch("http://192.168.1.1/${from}", { mode: "no-cors" }).catch(() => {}); fetch("http://other.org/${from}", { mode: "no-cors" });`;
  lab.pages["service.com/"] = page(`<script>new Worker("/worker.js"); navigator.serviceWorker.register("/service.js"); try { new SharedWorker("/shared.js") } catch {}</script>`);
  lab.pages["service.com/worker.js"] = js(`${ask("worker")} new Worker("/nested.js")`);
  lab.pages["service.com/nested.js"] = js(ask("nested"));
  lab.pages["service.com/service.js"] = js(ask("service"));
  lab.pages["service.com/shared.js"] = js(ask("shared"));
  await lab.visit("http://service.com/");
  expect(lab.reached).toEqual(expect.arrayContaining(["other.org/worker", "other.org/nested"]));
  expect(lab.reached.filter((a) => a.startsWith("192."))).toEqual([]);
});

test("starts clean: nothing is left from the last visit", async ({ lab }) => {
  lab.pages["a.com/"] = page(`<script>document.title = document.cookie + (localStorage.x ?? "clean"); document.cookie = "seen=1"; localStorage.x = "dirty"</script>`);
  expect((await lab.visit("http://a.com/")).title).toBe("clean");
  expect((await lab.visit("http://a.com/")).title).toBe("clean");
});

test.describe("when the browser itself refuses pages without https", () => {
  test.use({ warnsAboutHttp: true });
  test("doesn't claim that the site is unreachable", async ({ lab }) => {
    lab.pages["shop.com/"] = page("<h1>Welcome</h1>");
    expect((await lab.visit("http://shop.com/")).ending).toBe("failed");
  });
});
