import type { Sight } from "../engine/online";
import { openDevtools, type BrowserEvent, type Wire } from "./devtools";
import { FIND_FORMS } from "./forms";
import { checkTarget } from "./target";

export type { Sight };

interface Options {
  /** The page can't use QReader's own server. */
  ownHost: string;
  /** The longest a visit may take, in milliseconds. */
  patience?: number;
  /** How long the page must be quiet before we look, because scripts often add forms or send people on. */
  settle?: number;
}

/** A phone, because most QR codes are opened on one. */
const SCREEN = { width: 390, height: 700, deviceScaleFactor: 1.5, mobile: true };
/** Enough for normal pages. Stops a page from using us to flood other sites. */
const MOST_REQUESTS = 300;
const MOST_FRAMES = 12;
/** In base64 characters. */
const LARGEST_PICTURE = 1_000_000;

/** These could reach other computers without asking us first, and no picture needs them. */
const CLOSE_SIDE_DOORS = `for (const name of ["WebSocket", "WebSocketStream", "WebTransport", "RTCPeerConnection", "webkitRTCPeerConnection", "SharedWorker"]) delete globalThis[name];`;

/**
 * Opens a link in a remote browser and describes what it sees. Never types, clicks or keeps files.
 * Every request the page makes must lead to a public website.
 */
export async function visitPage(wire: Wire, url: URL, { ownHost, patience = 12_000, settle = 1_500 }: Options): Promise<Sight> {
  const deadline = Date.now() + patience;
  const sight: Sight = { ending: "failed", asksFor: [] };
  /** Our page and the frames inside it that Chrome runs separately. */
  const sessions = new Set<string>();
  const page = { contextId: "", targetId: "", sessionId: "" };
  let requests = 0;
  let isOver = false;
  let isLoaded = false;
  /** The browser shows its own error page instead of the site. */
  let isErrorPage = false;
  let lastError = "";
  let lastChange = Date.now();

  const { send } = openDevtools(wire, hear);

  function hear({ method, params, sessionId }: BrowserEvent) {
    const isPage = sessionId === page.sessionId;
    switch (method) {
      case "Fetch.requestPaused":
        return void decide(params, sessionId!);
      case "Target.attachedToTarget":
        // When a guard can't be set, the frame or worker stays paused.
        return void meet(params).catch(() => {});
      case "Page.javascriptDialogOpening":
        return void send("Page.handleJavaScriptDialog", { accept: params.type === "beforeunload" }, sessionId);
      case "Browser.downloadWillBegin":
        sight.file = endingOf(params.suggestedFilename);
        return;
      case "Network.loadingFailed":
        if (isPage && params.type === "Document") lastError = params.errorText;
        return;
      case "Page.frameNavigated": {
        if (!isPage || params.frame.parentId) return;
        isErrorPage = Boolean(params.frame.unreachableUrl);
        if (isErrorPage) {
          delete sight.certificate;
          if (isBadCertificate(lastError)) sight.certificate = "invalid";
        }
        // Even a page that didn't open is where the link leads, unless it's in a private network.
        const address = params.frame.unreachableUrl ?? params.frame.url;
        if ("url" in checkTarget(address, ownHost)) sight.finalUrl = address + (params.frame.urlFragment ?? "");
        isLoaded = false;
        lastChange = Date.now();
        return;
      }
      case "Page.loadEventFired":
        if (!isPage) return;
        isLoaded = true;
        lastChange = Date.now();
        return;
      case "Network.responseReceived": {
        const details = params.response.securityDetails;
        if (!isPage || params.type !== "Document" || params.frameId !== page.targetId) return;
        if (details) sight.certificate = { until: new Date(details.validTo * 1000).toISOString().slice(0, 10) };
        else delete sight.certificate;
      }
    }
  }

  /** Lets a request through only when it leads to a public website. */
  function decide({ requestId, request, resourceType, frameId }: BrowserEvent["params"], sessionId: string) {
    const target = checkTarget(request.url, ownHost);
    const isAllowed = "url" in target && !isOver && ++requests <= MOST_REQUESTS;
    if ("refused" in target && resourceType === "Document" && frameId === page.targetId) sight.refused = target.refused;
    if (isAllowed) send("Fetch.continueRequest", { requestId }, sessionId);
    else send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }, sessionId);
  }

  /** Frames and workers start paused, so they are guarded before they can do anything. */
  async function meet({ sessionId, targetInfo }: BrowserEvent["params"]) {
    if (targetInfo.targetId === page.targetId || targetInfo.browserContextId !== page.contextId) return;
    if (targetInfo.type === "iframe") {
      await guard(sessionId);
      sessions.add(sessionId);
    } else if (targetInfo.type === "worker") {
      // Its requests go through the frame that started it, which is already guarded.
      await Promise.all([
        send("Runtime.evaluate", { expression: CLOSE_SIDE_DOORS }, sessionId),
        send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId),
      ]);
      send("Runtime.runIfWaitingForDebugger", {}, sessionId);
    } else if (targetInfo.type === "page") {
      send("Target.closeTarget", { targetId: targetInfo.targetId });
    }
    // Anything else, such as a service worker, stays paused.
  }

  async function guard(sessionId: string) {
    await Promise.all([
      send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, sessionId),
      send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId),
      send("Page.enable", {}, sessionId),
      send("Page.addScriptToEvaluateOnNewDocument", { source: CLOSE_SIDE_DOORS, runImmediately: true }, sessionId),
      send("Network.enable", {}, sessionId),
      send("Network.setBypassServiceWorker", { bypass: true }, sessionId),
    ]);
    await send("Runtime.runIfWaitingForDebugger", {}, sessionId);
  }

  /** The answer, or nothing when the page is stuck or time is up. */
  async function within<T>(milliseconds: number, answer: Promise<T>): Promise<T | undefined> {
    let stop = () => {};
    const late = new Promise<undefined>((give) => {
      const timer = setTimeout(() => give(undefined), Math.min(milliseconds, deadline - Date.now()));
      stop = () => clearTimeout(timer);
    });
    return Promise.race([answer.catch(() => undefined), late]).finally(stop);
  }

  async function open() {
    // Its own empty storage, thrown away afterwards.
    page.contextId = (await send("Target.createBrowserContext", { disposeOnDetach: true })).browserContextId;
    const browserContextId = page.contextId;
    const [{ targetId }, { product }] = await Promise.all([
      send("Target.createTarget", { url: "about:blank", browserContextId }),
      send("Browser.getVersion"),
    ]);
    // Noted before attaching, because Chrome announces our own page like any other.
    page.targetId = targetId;
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    page.sessionId = sessionId;
    sessions.add(sessionId);
    const version = String(product).match(/\/(\d+)/)?.[1] ?? "150";
    await Promise.all([
      send("Browser.setDownloadBehavior", { behavior: "deny", browserContextId, eventsEnabled: true }),
      send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }),
      send("Emulation.setDeviceMetricsOverride", SCREEN, sessionId),
      send(
        "Emulation.setUserAgentOverride",
        { userAgent: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version}.0.0.0 Mobile Safari/537.36` },
        sessionId,
      ),
      guard(sessionId),
    ]);
  }

  async function forms(): Promise<Sight["asksFor"]> {
    const trees = await Promise.all([...sessions].map(async (sessionId) => {
      const answer = await within(1_000, send("Page.getFrameTree", {}, sessionId));
      return framesIn(answer?.frameTree).map((frameId) => ({ frameId, sessionId }));
    }));
    const answers = await Promise.all(trees.flat().slice(0, MOST_FRAMES).map(async ({ frameId, sessionId }) => {
      const world = await within(1_000, send("Page.createIsolatedWorld", { frameId, worldName: "qreader" }, sessionId));
      if (!world) return undefined;
      const look = { expression: FIND_FORMS, contextId: world.executionContextId, returnByValue: true, timeout: 1_000 };
      return (await within(1_500, send("Runtime.evaluate", look, sessionId)))?.result?.value;
    }));
    return (["password", "card"] as const).filter((kind) => answers.some((answer) => answer?.[kind] === true));
  }

  async function takePicture(): Promise<string | undefined> {
    for (const quality of [60, 25]) {
      const answer = await within(3_000, send("Page.captureScreenshot", { format: "jpeg", quality }, page.sessionId));
      if (!answer || answer.data.length <= LARGEST_PICTURE) return answer?.data;
    }
    return undefined;
  }

  try {
    if (!(await within(5_000, open().then(() => true)))) return sight;
    const start = await within(patience, send("Page.navigate", { url: url.href }, page.sessionId));
    if (start?.errorText) {
      const isAborted = start.errorText === "net::ERR_ABORTED";
      // A download also stops the page from opening. The browser says so a moment later.
      for (let tries = 0; isAborted && !sight.file && tries < 20; tries++) await pause(50);
      if (sight.file) sight.ending = "seen";
      else if (sight.refused) sight.ending = "refused";
      // Our own refusals look the same, so this comes after them. There is no way to continue: the warning has no button here.
      else if (start.errorText === "net::ERR_BLOCKED_BY_CLIENT") sight.ending = "no-https";
      // A site can also answer with nothing. That doesn't mean that it can't be reached.
      else if (!isAborted) sight.ending = "unreachable";
      if (isBadCertificate(start.errorText)) sight.certificate = "invalid";
      return sight;
    }
    // Leaves time to look at a page that never becomes quiet.
    const lookBy = deadline - Math.min(4_000, patience / 3);
    while (Date.now() < lookBy && !(isLoaded && Date.now() - lastChange >= settle)) {
      await pause(50);
    }

    sight.ending = "seen";
    if (!sight.finalUrl || isErrorPage) return sight;
    const [asksFor, picture, title] = await Promise.all([
      forms(),
      takePicture(),
      within(1_000, send("Target.getTargetInfo", { targetId: page.targetId })),
    ]);
    sight.asksFor = asksFor;
    if (picture) sight.picture = picture;
    if (title?.targetInfo.title) sight.title = String(title.targetInfo.title).slice(0, 200);
    return sight;
  } catch {
    return sight;
  } finally {
    isOver = true;
  }
}

const isBadCertificate = (error: string) => /ERR_(?:CERT|SSL_(?:OBSOLETE|WEAK))_/.test(error);

const pause = (milliseconds: number) => new Promise((next) => setTimeout(next, milliseconds));

interface FrameTree {
  frame: { id: string };
  childFrames?: FrameTree[];
}
const framesIn = (tree?: FrameTree): string[] => (tree ? [tree.frame.id, ...(tree.childFrames ?? []).flatMap(framesIn)] : []);

/** "apk" for "Photo.JPG.apk". Only the ending is kept, because the name is the page's own text. */
const endingOf = (name: unknown) => String(name).toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "unknown";
