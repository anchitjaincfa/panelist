/**
 * Every navigation entry in Panelist, declared up front.
 *
 * Foundation pre-declares all of these so that nine parallel agents never edit
 * a shared file to add their own route. Acceptance criterion 12 walks this
 * list: every entry must load and render at least one `data-engine-value`.
 *
 * This file imports nothing. It is data.
 */

export type NavGroup =
  | "Overview"
  | "Get on panels"
  | "Get paid"
  | "Decide"
  | "Practice"
  | "Method";

export type NavDomain =
  | "home"
  | "credentialing"
  | "enrollment"
  | "roster"
  | "revenue"
  | "independence"
  | "provider"
  | "evalx"
  | "methodology";

export interface NavEntry {
  /** Route path. Also the identity used by the acceptance sweep. */
  readonly href: string;
  /** Sidebar label. Sentence case, no title case, no emoji. */
  readonly label: string;
  readonly group: NavGroup;
  /** One line, shown as the sidebar tooltip and on the home index. */
  readonly description: string;
  readonly domain: NavDomain;
  /** All entries ship enabled. A dark route is a route nobody checks. */
  readonly enabled: boolean;
}

export const NAV_GROUP_ORDER: readonly NavGroup[] = [
  "Overview",
  "Get on panels",
  "Get paid",
  "Decide",
  "Practice",
  "Method",
];

export const NAV: readonly NavEntry[] = [
  {
    href: "/",
    label: "Today",
    group: "Overview",
    description: "What changed since the last time the clock moved, and what needs a decision now.",
    domain: "home",
    enabled: true,
  },
  {
    href: "/credentialing",
    label: "Credentialing",
    group: "Get on panels",
    description:
      "Application pipeline by payer, stall detection, readiness, days to first dollar, and the recredentialing calendar.",
    domain: "credentialing",
    enabled: true,
  },
  {
    href: "/enrollment",
    label: "Enrollment & denials",
    group: "Get on panels",
    description:
      "Enrollment at full grain, denial triage into ranked hypotheses, discriminating evidence, and the work queue.",
    domain: "enrollment",
    enabled: true,
  },
  {
    href: "/roster",
    label: "Group & roster",
    group: "Get on panels",
    description:
      "Roster membership, delegated credentialing status, bulk roster additions behind a propose-only approval gate.",
    domain: "roster",
    enabled: true,
  },
  {
    href: "/revenue",
    label: "Revenue & AR",
    group: "Get paid",
    description:
      "Claims ledger, accounts receivable against behavioral-health benchmarks, fee schedules, and retro and hold exposure.",
    domain: "revenue",
    enabled: true,
  },
  {
    href: "/independence",
    label: "Independence analyzer",
    group: "Decide",
    description:
      "Break-even session volume for holding your own contract versus joining a platform, with the exit-cost panel.",
    domain: "independence",
    enabled: true,
  },
  {
    href: "/provider",
    label: "Provider profile",
    group: "Practice",
    description:
      "CAQH sections and the 120-day attestation, gap detector, document vault, and the expirables radar.",
    domain: "provider",
    enabled: true,
  },
  // `/eval` was briefly removed during integration because the route did not exist yet — the
  // eval harness was being built in parallel and had not landed. It has since shipped
  // (`src/eval/**` + `src/app/(app)/eval/`), so the entry is restored. It is the scoreboard
  // that publishes where the reasoner is WRONG, which is the point of shipping it at all.
  {
    href: "/eval",
    label: "How often it is wrong",
    group: "Method",
    description:
      "Scored against hidden ground truth on 300 sealed worlds: harm rate, abstention, and accuracy beside a majority-class and a denial-code-lookup baseline. Losses first.",
    domain: "evalx",
    enabled: true,
  },
  {
    href: "/methodology",
    label: "Methodology",
    group: "Method",
    description:
      "Where every number on these screens comes from, what is cited, what is assumed, and what this sandbox does not claim to know.",
    domain: "methodology",
    enabled: true,
  },
];

export function navByGroup(): { group: NavGroup; entries: NavEntry[] }[] {
  return NAV_GROUP_ORDER.map((group) => ({
    group,
    entries: NAV.filter((e) => e.group === group && e.enabled),
  })).filter((g) => g.entries.length > 0);
}

export function navEntryFor(pathname: string): NavEntry | undefined {
  const exact = NAV.find((e) => e.href === pathname);
  if (exact) return exact;
  return NAV.filter((e) => e.href !== "/")
    .filter((e) => pathname.startsWith(e.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
