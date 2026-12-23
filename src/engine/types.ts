/** How much a finding counts towards the verdict. */
export type Severity = "strong" | "medium" | "weak" | "info";

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
}

/** What a scanned, pasted or uploaded text turned out to be. */
export type ParsedInput =
  | { kind: "link"; raw: string; url: URL }
  | { kind: "other"; raw: string; label: string };
