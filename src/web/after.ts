import type { Language, PlainText } from "../engine/language";
import type { ParsedInput } from "../engine/types";

/** What someone may have done before they noticed a scam. The first step is always the most urgent. */
export interface Situation {
  id: "opened" | "password" | "card" | "code" | "money" | "download" | "device" | "call";
  title: PlainText;
  steps: [action: PlainText, detail: PlainText][];
}

/** Official pages with more help. */
export const HELP: Record<Language, { name: string; href: string }[]> = {
  en: [
    { name: "NCSC (UK)", href: "https://www.ncsc.gov.uk/collection/phishing-scams" },
    { name: "FTC (US)", href: "https://consumer.ftc.gov/articles/what-do-if-you-were-scammed" },
  ],
  es: [
    { name: "INCIBE (España)", href: "https://www.incibe.es/ciudadania/atencion-telefonica" },
    { name: "FTC (EE. UU.)", href: "https://consumidor.ftc.gov/articulos/que-hacer-si-lo-estafaron" },
  ],
};

/** Based on the advice of the NCSC, the FTC and WhatsApp. */
export const SITUATIONS: Situation[] = [
  {
    id: "opened",
    title: "I only opened the page",
    steps: [
      ["Close the page.", "If you typed nothing and installed nothing, you probably don’t need to do more."],
      ["Delete anything it downloaded.", "Don’t open it first."],
      ["Block its notifications", "in your browser’s settings, if you allowed them."],
      ["Install pending updates", "for your device and browser."],
    ],
  },
  {
    id: "password",
    title: "I typed a password",
    steps: [
      ["Change it now.", "Open the real site or app yourself, not through the link."],
      ["Change it everywhere else you use it.", "Start with your email, because it can reset your other passwords."],
      ["Log out devices you don’t recognize.", "Most accounts list them under Security."],
      ["Turn on two-step login.", "Then a password alone isn’t enough to get in."],
    ],
  },
  {
    id: "card",
    title: "I entered card or bank details",
    steps: [
      ["Call your bank now.", "Use the number on your card, and ask to block it."],
      ["Look through your recent payments.", "Report any that aren’t yours, even small ones."],
      ["Watch out for calls “from your bank”.", "Scammers often call next. Hang up and call the number on your card."],
    ],
  },
  {
    id: "code",
    title: "I gave someone a login code",
    steps: [
      ["Open that account now", "in its real app or site, and log out all other devices."],
      ["Change its password", "and turn on two-step login."],
      ["Was it a bank code? Call your bank.", "Use the number on your card."],
      ["Can’t get in?", "Use “Forgot password” in the real app or site to recover the account."],
    ],
  },
  {
    id: "money",
    title: "I sent money",
    steps: [
      ["Contact your bank or payment app now.", "Ask them to stop or reverse the payment."],
      ["Keep the evidence:", "receipts, messages and the link."],
      ["Report it to the police.", "Your bank may ask for the report."],
      ["Ignore offers to get your money back for a fee.", "That’s usually a second scam."],
    ],
  },
  {
    id: "download",
    title: "I downloaded or installed something",
    steps: [
      ["Not opened yet? Delete it.", "Then you’re probably fine."],
      ["Opened it? Disconnect from the internet.", "Turn off Wi-Fi and mobile data."],
      ["Remove the app, and run a full antivirus scan", "if your device has antivirus."],
      ["Change your important passwords from another device.", "Start with your email and bank."],
      ["Did someone control your screen? Call your bank.", "They may have seen or used your accounts."],
    ],
  },
  {
    id: "device",
    title: "I linked a device to my chats",
    steps: [
      ["Open “Linked devices” in the app’s settings.", "In Telegram, it’s called “Devices”."],
      ["Log out every device that isn’t yours.", "It loses access to new messages."],
      ["Warn your contacts.", "Someone may write to them as you and ask for money."],
      ["Turn on two-step verification", "in the app’s settings."],
    ],
  },
  {
    id: "call",
    title: "I called a code with * or #",
    steps: [
      ["Dial ##002# and press call.", "On most mobile networks, this stops sending your calls to someone else."],
      ["Ask your phone company to confirm it.", "Some use other codes."],
      ["Check your bank, email and chat accounts.", "Scammers use redirected calls to receive login codes."],
    ],
  },
];

/** The situation that fits a scanned code best, if there is one. */
export function likelySituation(input: ParsedInput): Situation["id"] | undefined {
  if (input.kind === "link") return undefined;
  if (input.label === "Device link") return "device";
  if (input.label === "Payment request") return "money";
  if (input.label === "Phone number" && /[*#]|%23/.test(input.raw)) return "call";
  return undefined;
}
