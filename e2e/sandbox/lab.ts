import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as base } from "@playwright/test";
import { visitPage, type Sight } from "../../src/worker/visit";

type Reply = string | { status?: number; headers?: Record<string, string>; body?: string };

export interface Lab {
  /** What each address answers, such as `scam.com/login`. Anything else is an empty page. */
  pages: Record<string, Reply>;
  /** Every address the browser reached. */
  reached: string[];
  visit(address: string, patience?: number): Promise<Sight>;
}

/** A real Chrome with an empty profile. Every site name leads to a small server on this computer, never to the internet. */
export const test = base.extend<{ lab: Lab; warnsAboutHttp: boolean }>({
  /** Newer versions of Chrome put a warning in front of every page without https. */
  warnsAboutHttp: [false, { option: true }],
  lab: async ({ warnsAboutHttp }, use) => {
    const pages: Lab["pages"] = {};
    const reached: string[] = [];
    const answer: http.RequestListener = (request, response) => {
      const address = `${request.headers.host}${request.url}`;
      reached.push(address);
      const reply = pages[address] ?? "";
      const { status = 200, headers = {}, body = "" } = typeof reply === "string" ? { body: reply } : reply;
      response.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers }).end(body);
    };
    const profile = mkdtempSync(join(tmpdir(), "qreader-sandbox-"));
    const [key, cert] = [join(profile, "key.pem"), join(profile, "cert.pem")];
    // Made by ourselves, so no browser trusts it.
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "1", "-subj", "/CN=lab", "-keyout", key, "-out", cert], { stdio: "ignore" });
    const servers = [http.createServer(answer), https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, answer)];
    const [port, securePort] = await Promise.all(servers.map(async (server) => {
      server.on("upgrade", (request, socket) => {
        reached.push(`${request.headers.host}${request.url}`);
        socket.destroy();
      });
      await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
      return (server.address() as AddressInfo).port;
    }));
    // The clock check is Chrome's own request, not the page's.
    const off = ["NetworkTimeServiceQuerying", ...(warnsAboutHttp ? [] : ["HttpsUpgrades", "HttpsFirstBalancedMode", "HttpsFirstBalancedModeAutoEnable"])];
    const chrome = spawn("google-chrome", [
      "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-popup-blocking",
      "--disable-background-networking", "--disable-component-update", "--disable-sync",
      // Pages without https can't have service workers, which this one needs.
      "--unsafely-treat-insecure-origin-as-secure=http://service.com",
      `--disable-features=${off.join(",")}`,
      `--host-resolver-rules=MAP *:443 127.0.0.1:${securePort}, MAP * 127.0.0.1:${port}`, "about:blank",
    ]);
    const endpoint = await new Promise<string>((found, fail) => {
      let text = "";
      chrome.stderr.on("data", (chunk) => {
        text += chunk;
        const match = text.match(/listening on (ws:\S+)/);
        if (match) found(match[1]!);
      });
      chrome.on("exit", () => fail(new Error(`Chrome stopped: ${text.slice(0, 500)}`)));
    });

    await use({
      pages,
      reached,
      async visit(address, patience = 6_000) {
        const socket = new WebSocket(endpoint);
        await new Promise((open) => socket.addEventListener("open", open));
        try {
          return await visitPage(socket, new URL(address), { ownHost: "qreader.example.com", patience, settle: 400 });
        } finally {
          socket.close();
        }
      },
    });

    chrome.removeAllListeners("exit");
    const stopped = new Promise((done) => chrome.once("close", done));
    chrome.kill();
    await stopped;
    for (const server of servers) {
      server.closeAllConnections();
      server.close();
    }
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  },
});
