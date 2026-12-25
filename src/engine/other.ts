import { say, type PlainText } from "./language";
import { brandInTitle } from "./lookalike";
import { parseInput, webLinksIn } from "./parse";
import type { Finding, OtherKind, ParsedInput, Severity } from "./types";

export interface Part {
  name: string;
  value: string;
}

export interface Description {
  /** What using this code would do. */
  action?: string;
  level: "dangerous" | "suspicious" | "info";
  parts: Part[];
  findings: Finding[];
  /** Web links inside, which can be checked one by one. */
  links: string[];
}

type Other = Extract<ParsedInput, { kind: "other" }>;
type Reading = { parts: [name: PlainText, value: string | undefined][]; findings: Finding[]; urls?: string[] };

const finding = (severity: Severity, id: string, title: string, detail: string): Finding => ({ severity, id, title, detail });

const ACTIONS: Partial<Record<OtherKind, PlainText>> = {
  "Wi-Fi network": "Connects your device to this network.",
  "Phone number": "Starts a call to this number.",
  "Text message": "Writes a message for you to send.",
  Email: "Writes an email for you to send.",
  Location: "Opens a place on the map.",
  "Contact card": "Saves this contact on your device.",
  "Calendar event": "Adds this event to your calendar.",
  "Payment request": "Asks you to send money.",
  "Login code setup": "Adds an account to your authenticator app.",
  "Device link": "Gives another device access to your messages.",
  "App link": "Opens an app on your device.",
  "Text with several links": "Check each link before you open it.",
};

const READERS: Partial<Record<OtherKind, (text: string) => Reading>> = {
  "Wi-Fi network": readWifi,
  "Phone number": readPhone,
  "Text message": readMessage,
  Email: readEmail,
  Location: readPlace,
  "Contact card": readContact,
  "Calendar event": readEvent,
  "Payment request": readPayment,
  "Login code setup": readLoginSetup,
  "Device link": () => ({
    parts: [],
    findings: [
      finding(
        "strong",
        "links-device",
        say("Links a device to your account"),
        say("Whoever made this code could read your chats. It’s normal only on your own screen, while you add your own device."),
      ),
    ],
  }),
  "App link": readAppLink,
};

/** Explains a code that isn't a web link: what it would do, what's inside and its risks. Never opens anything. */
export function describeOther({ raw, label }: Other): Description {
  const text = raw.trim();
  const { parts = [], findings = [], urls = [] } = READERS[label]?.(text) ?? {};
  const shown = parts.map(([name, value]) => ({ name: say(name), value: clean(value ?? "") })).filter(({ value }) => value);
  const inText = label === "Text with several links" ? [text] : label === "App link" ? [] : shown.map(({ value }) => value);
  const count = (severity: Severity) => findings.filter((one) => one.severity === severity).length;
  const action = ACTIONS[label];
  return {
    action: action && say(action),
    level: count("strong") ? "dangerous" : count("medium") || count("weak") > 1 ? "suspicious" : "info",
    parts: shown,
    findings,
    links: [...new Set([...inText.flatMap(webLinksIn), ...urls.map(clean).filter((url) => parseInput(url).kind === "link")])],
  };
}

function readWifi(text: string): Reading {
  const get = fieldsOf(text.slice("wifi:".length));
  const isOpen = !get("P") || /^(?:nopass|wep)$/i.test(get("T") ?? "");
  return {
    parts: [["Network", get("S")], ["Password", get("P")]],
    findings: [
      ...(isOpen
        ? [finding("weak", "open-network", say("Weak or no protection"), say("People nearby could see or change what you send to sites without https."))]
        : []),
      finding(
        "info",
        "who-runs-it",
        say("Ask who runs this network"),
        say("They can see which sites you visit. If it asks you to install something or log in with a password you use elsewhere, disconnect."),
      ),
    ],
  };
}

function readPhone(text: string): Reading {
  const number = decode(text.slice("tel:".length));
  const dialed = number.replace(/[\s().-]/g, "");
  const parts: Reading["parts"] = [["Number", number]];
  // Codes such as **21*NUMBER# (mobile networks) and *72NUMBER (North America) send your calls to someone else.
  if (/^\*{1,2}(?:21|61|62|67|002|004|401)\*\+?\d{3,}/.test(dialed) || /^\*72\+?\d{3,}/.test(dialed)) {
    return {
      parts,
      findings: [
        finding(
          "strong",
          "redirects-calls",
          say("Sends your calls to someone else"),
          say("This isn’t a normal number. Scammers use codes like this to receive your calls, including login codes from your bank."),
        ),
      ],
    };
  }
  if (/[*#]/.test(dialed)) {
    return {
      parts,
      findings: [finding("medium", "phone-code", say("Not a normal phone number"), say("It’s a code for your phone or operator, and could change your settings."))],
    };
  }
  const cost = costOf(dialed);
  return {
    parts,
    findings: cost
      ? [cost]
      : [finding("info", "unknown-number", say("Make sure you know this number"), say("If it claims to be a bank or company, call the number on your card or its website instead."))],
  };
}

function readMessage(text: string): Reading {
  const rest = text.slice(text.indexOf(":") + 1);
  let to: string;
  let message: string | undefined;
  if (/^(?:sms|mms)to:/i.test(text) && !rest.includes("?")) {
    const end = rest.indexOf(":");
    to = decode(end < 0 ? rest : rest.slice(0, end));
    message = end < 0 ? undefined : rest.slice(end + 1);
  } else {
    to = decode(rest.split(/[?;]/)[0]!);
    message = parametersOf(rest)("body");
  }
  const cost = costOf(to.replace(/[\s().-]/g, ""));
  return {
    parts: [["To", to], ["Message", message]],
    findings: [
      ...(cost ? [cost] : []),
      ...(/^\d{3,6}$/.test(to)
        ? [finding("weak", "short-number", say("Short number"), say("A message to it can cost more than usual or start a paid subscription."))]
        : []),
      finding("info", "you-send-it", say("Nothing is sent until you press send"), say("Read it first. Sending it also shows them your number.")),
    ],
  };
}

function readEmail(text: string): Reading {
  const send = finding("info", "you-send-it", say("Nothing is sent until you press send"), say("Read it first. Sending it also shows them your address."));
  if (/^matmsg:/i.test(text)) {
    const get = fieldsOf(text.slice("matmsg:".length));
    return { parts: [["To", get("TO")], ["Subject", get("SUB")], ["Message", get("BODY")]], findings: [send] };
  }
  const address = text.replace(/^mailto:/i, "");
  const get = parametersOf(address);
  const hidden = get("bcc");
  return {
    parts: [
      ["To", [decode(address.split("?")[0]!), get("to")].filter(Boolean).join(", ")],
      ["Copy", get("cc")],
      ["Hidden copy", hidden],
      ["Subject", get("subject")],
      ["Message", get("body")],
    ],
    findings: [
      ...(hidden ? [finding("medium", "hidden-copy", say("Sends a hidden copy"), say("Someone else would get this email too: {address}.", { address: clean(hidden) }))] : []),
      send,
    ],
  };
}

function readPlace(text: string): Reading {
  const place = text.slice("geo:".length);
  return { parts: [["Place", parametersOf(place)("q")], ["Coordinates", place.split(/[?;]/)[0]]], findings: [] };
}

function readContact(text: string): Reading {
  const isCard = /^mecard:/i.test(text);
  const all = isCard ? allFieldsOf(text.slice("mecard:".length)) : linesOf(text);
  const values = (key: string) => all.filter(([name]) => name === key).map(([, value]) => value);
  const joined = (key: string) => values(key).join(", ");
  // Written as "Last;First" or "Last,First".
  const [last, first] = (values("N")[0] ?? "").split(isCard ? "," : ";");
  const name = values("FN")[0] || [first, last].filter(Boolean).join(" ");
  const organization = values("ORG")[0]?.split(";").filter(Boolean).join(", ");
  const brand = brandInTitle(clean([name, organization].join(" ")), { site: "", name: "", ending: "", subdomain: "", isShared: false });
  return {
    parts: [["Name", name], ["Organization", organization], ["Phone", joined("TEL")], ["Email", joined("EMAIL")], ["Website", joined("URL")], ["Note", joined("NOTE")]],
    findings: [
      ...(brand
        ? [finding("medium", "uses-brand", say("Uses the name {name}", { name: brand.name }), say("We can’t confirm it’s really {name}. Use the number on its website or on your card.", { name: brand.name }))]
        : []),
      finding("info", "anyone-can-write", say("Anyone can write any name here"), say("Once it’s saved, calls from this number show that name. Save it only if you know who it is.")),
    ],
    urls: values("URL"),
  };
}

function readEvent(text: string): Reading {
  const all = linesOf(text);
  // A calendar can hold settings before its first event.
  const start = all.findIndex(([name, value]) => name === "BEGIN" && /^vevent$/i.test(value));
  const get = (key: string) => all.slice(Math.max(0, start)).find(([name]) => name === key)?.[1];
  return {
    parts: [["Title", get("SUMMARY")], ["Starts", readableDate(get("DTSTART"))], ["Place", get("LOCATION")], ["Details", get("DESCRIPTION")], ["Website", get("URL")]],
    findings: [finding("info", "event-links", say("Be careful with links in events"), say("Scammers use reminders to bring you back to their site later."))],
    urls: [get("URL") ?? ""],
  };
}

function readPayment(text: string): Reading {
  return {
    parts: paymentParts(text),
    findings: [
      finding(
        "medium",
        "pays-someone",
        say("You may not get this money back"),
        say("Check the name in your payment app before you confirm. Scammers stick their codes over real ones. You never need to scan a code to receive money."),
      ),
    ],
  };
}

function paymentParts(text: string): Reading["parts"] {
  if (/^bcd\s/i.test(text)) {
    // The fixed lines of a European bank transfer.
    const lines = text.split(/\r?\n/);
    const [, currency = "", amount = ""] = lines[7]?.match(/^([A-Z]{3})([\d.]+)$/) ?? [];
    return [["Name", lines[5]], ["To", lines[6]], ["Amount", `${amount} ${currency}`], ["Note", lines[10] || lines[9]]];
  }
  if (/^\d/.test(text)) {
    const get = shopCodeFields(text);
    const amount = get("54");
    return [["Name", get("59")], ["City", get("60")], ["Amount", amount && `${amount} ${CURRENCIES[get("53") ?? ""] ?? ""}`]];
  }
  const scheme = text.slice(0, text.indexOf(":")).toLowerCase();
  const rest = text.slice(scheme.length + 1);
  const get = parametersOf(rest);
  const address = decode(rest.split("?")[0]!);
  if (scheme === "upi") return [["Name", get("pn")], ["To", get("pa")], ["Amount", get("am") && `${get("am")} ${get("cu") ?? ""}`], ["Note", get("tn")]];
  if (scheme === "ethereum") {
    // With "/transfer", the first address is only the token's, and the amount counts its smallest units.
    if (/\/transfer$/i.test(address)) return [["To", get("address")]];
    const wei = Number(get("value"));
    return [["To", address.replace(/^pay-/, "").replace(/[@/].*$/, "")], ["Amount", wei > 0 ? `${wei / 1e18} ETH` : undefined]];
  }
  const unit = { bitcoin: "BTC", litecoin: "LTC" }[scheme];
  const amount = get("amount");
  return [["Name", get("label")], ["To", address], ["Amount", amount && `${amount} ${unit ?? ""}`], ["Note", get("message")]];
}

/** Payment codes in shops (Pix, UPI, PayNow and many others) are a row of: 2 digits for the field, 2 for its length, its value. */
function shopCodeFields(text: string): (field: string) => string | undefined {
  const fields = new Map<string, string>();
  for (let at = 0; at + 4 <= text.length; ) {
    const length = Number(text.slice(at + 2, at + 4));
    if (Number.isNaN(length)) break;
    fields.set(text.slice(at, at + 2), text.slice(at + 4, at + 4 + length));
    at += 4 + length;
  }
  return (field) => fields.get(field);
}

/** The numbers that ISO 4217 gives to currencies used with such codes. */
const CURRENCIES: Record<string, string> = {
  "032": "ARS", "068": "BOB", "152": "CLP", "156": "CNY", "170": "COP", "344": "HKD", "356": "INR", "360": "IDR", "458": "MYR",
  "484": "MXN", "600": "PYG", "604": "PEN", "608": "PHP", "702": "SGD", "704": "VND", "764": "THB", "840": "USD", "858": "UYU",
  "978": "EUR", "986": "BRL",
};

function readLoginSetup(text: string): Reading {
  const [path = ""] = text.replace(/^otpauth:(?:\/\/[^/?]*\/?)?/i, "").split("?");
  const name = decode(path);
  const [service, account] = name.includes(":") ? [name.slice(0, name.indexOf(":")), name.slice(name.indexOf(":") + 1)] : ["", name];
  return {
    parts: [["Service", parametersOf(text)("issuer") || service], ["Account", account]],
    findings: [
      finding(
        "info",
        "keep-secret",
        say("Keep this code secret"),
        say("Anyone who sees it can create your login codes. Scan it only while you turn on two-step login yourself."),
      ),
    ],
  };
}

function readAppLink(text: string): Reading {
  const scheme = text.slice(0, text.indexOf(":")).toLowerCase();
  if (scheme === "itms-services") {
    return {
      parts: [],
      findings: [finding("strong", "installs-app", say("Installs an app from outside the App Store"), say("Apple hasn’t checked it, and it could spy on you. Install apps only from the official store."))],
    };
  }
  if (scheme === "intent") {
    return {
      parts: [],
      findings: [finding("medium", "opens-any-app", say("Can open any app"), say("Links like this give apps instructions that we can’t check."))],
    };
  }
  return {
    parts: [["App", scheme]],
    findings: [finding("info", "opens-app", say("We can’t check what the app will do"), say("Read what it shows before you confirm anything."))],
  };
}

/** Numbers that charge extra, only where the whole range is known to. Many others exist. */
function costOf(dialed: string): Finding | undefined {
  return /^(?:\+|00)(?:979|1900\d{7}$|449|3480[367]|3389|49900|61190|3190[069])/.test(dialed)
    ? finding("medium", "costly-number", say("This number can charge you extra"), say("Numbers that start like this add a fee to your phone bill."))
    : undefined;
}

/** `S:Cafe;P:a\;b;;`, where a backslash keeps the next character as it is. */
function allFieldsOf(text: string): [key: string, value: string][] {
  return (text.match(/(?:\\[^]|[^;\\])+/g) ?? [])
    .filter((field) => field.includes(":"))
    .map((field) => [field.slice(0, field.indexOf(":")).trim().toUpperCase(), unescape(field.slice(field.indexOf(":") + 1))]);
}

function fieldsOf(text: string): (key: string) => string | undefined {
  const all = allFieldsOf(text);
  return (key) => all.find(([name]) => name === key)?.[1];
}

/** The lines of a contact or event, such as `item1.TEL;TYPE=cell:+15550100`. A line that starts with a space continues the last one. */
function linesOf(text: string): [key: string, value: string][] {
  return text
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/)
    .filter((line) => line.includes(":"))
    .map((line) => {
      const [key = ""] = line.split(/[:;]/);
      return [key.replace(/^.*\./, "").trim().toUpperCase(), unescape(line.slice(line.indexOf(":") + 1)).trim()];
    });
}

const unescape = (text: string) => text.replace(/\\([^])/g, (_, next: string) => (/n/i.test(next) ? "\n" : next));

/** The values after "?". Unlike in web forms, "+" means itself. */
function parametersOf(text: string): (key: string) => string | undefined {
  const query = text.includes("?") ? text.slice(text.indexOf("?") + 1) : "";
  const all = query.split("&").map((pair) => pair.split(/=([^]*)/));
  return (key) => {
    const value = all.find(([name]) => name!.toLowerCase() === key)?.[1];
    return value === undefined ? undefined : decode(value);
  };
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Removes characters that take no space or change the writing direction, which could disguise a value. */
const clean = (text: string) => text.replace(/(?!\n)[\p{Cc}\p{Cf}]/gu, "").trim();

/** `20270103T180000Z` as `2027-01-03 18:00 UTC`. */
function readableDate(date: string | undefined): string | undefined {
  const [, year, month, day, hour, minute, utc] = date?.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(?:\d\d)?(Z)?)?$/) ?? [];
  if (!year) return date;
  return `${year}-${month}-${day}${hour ? ` ${hour}:${minute}${utc ? " UTC" : ""}` : ""}`;
}
