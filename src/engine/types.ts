/** How much a finding counts towards the verdict. */
export type Severity = "strong" | "medium" | "weak" | "info";

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  /** For sources that want credit or an explanation shown with their warning. */
  links?: { text: string; href: string }[];
  /** The source asks us not to present this as certain. */
  isSuspicion?: boolean;
}

export type OtherKind =
  | "Wi-Fi network"
  | "Phone number"
  | "Text message"
  | "Email"
  | "Location"
  | "Contact card"
  | "Calendar event"
  | "Payment request"
  | "Login code setup"
  | "Device link"
  | "App link"
  | "Text with several links"
  | "Plain text"
  | "Broken link"
  | "Nothing";

/** What a scanned, pasted or uploaded text turned out to be. */
export type ParsedInput =
  | { kind: "link"; raw: string; url: URL }
  | { kind: "other"; raw: string; label: OtherKind };
