/**
 * Presentation primitives. FROZEN.
 *
 * **`view/` HAS NO ARITHMETIC.** No `*`, `/`, `%`, `-`, `+=`, `++`, `Math.*`, `.reduce`.
 * Every number that reaches a screen arrives here ALREADY FORMATTED as a string by
 * `engine/format.ts`. This file contains comparisons and object construction only.
 *
 * `app/**` imports `view/**` only — never `engine/**` or `sim/**` (Boundary 2).
 */

/** CONTRACT §5.15 tone thresholds. */
export type Tone = 'ok' | 'warn' | 'late' | 'none';

/**
 * `fromToday`: today = 0, tomorrow = +1, yesterday = -1. This is exactly the value agents
 * recompute wrongly against the wall clock, which is why it is carried, never derived in a
 * component.
 */
export type Day = {
  readonly iso: string;
  readonly display: string;
  readonly fromToday: number;
  readonly tone: Tone;
};

/**
 * Tone from a deadline offset. Comparisons only — no arithmetic.
 * `late` if < 0 · `warn` if 0..7 · `ok` if > 7 · `none` if there is no deadline.
 */
export function toneFor(fromToday: number | null): Tone {
  if (fromToday === null) return 'none';
  if (fromToday < 0) return 'late';
  if (fromToday <= 7) return 'warn';
  return 'ok';
}

/** Build a `Day` from already-computed values. No date math happens in `view/`. */
export function day(iso: string, display: string, fromToday: number): Day {
  return { iso, display, fromToday, tone: toneFor(fromToday) };
}

export const NO_DAY: Day = { iso: '', display: 'unknown', fromToday: 0, tone: 'none' };

/* ────────────────────────────── provenance ────────────────────────────── */

/** Provenance lives on INPUTS, not outputs. Five badge states on every number is confetti. */
export type ProvenanceKind = 'statutory' | 'published' | 'estimated' | 'user' | 'unknown';

export type Provenance = {
  readonly kind: ProvenanceKind;
  /** Citation URL, or the empty string for `user` / `unknown`. */
  readonly source: string;
  /** ISO date the citation was last checked. */
  readonly lastVerified: string;
  readonly note: string | null;
};

/** A value that carries where it came from. Rendered with badge + citation + lastVerified. */
export type Sourced<T> = {
  readonly value: T;
  readonly provenance: Provenance;
};

export function sourced<T>(value: T, provenance: Provenance): Sourced<T> {
  return { value, provenance };
}

export const USER_PROVENANCE: Provenance = {
  kind: 'user', source: '', lastVerified: '', note: 'You set this.',
};

export const UNKNOWN_PROVENANCE: Provenance = {
  kind: 'unknown', source: '', lastVerified: '', note: 'Not knowable from what we can observe.',
};

/* ────────────────────────────── pass-through display types ────────────────────────────── */

/** An already-formatted money string, e.g. `"$125.25"`. NEVER a number. */
export type Money = string;
/** An already-formatted percent string to one decimal, e.g. `"11.8%"`, or `"unknown"`. */
export type Percent = string;
/** An already-formatted integer string, e.g. `"1,234"`. */
export type Count = string;
/** Plain display text produced by engine (enum humanization, templated sentences). */
export type Text = string;

export const UNKNOWN_TEXT = 'unknown';

/**
 * An output number that depends on an editable assumption carries AT MOST this one subtle
 * marker. It never carries a full provenance badge — that belongs on the input.
 */
export type Assumed<T> = {
  readonly value: T;
  readonly dependsOnAssumption: boolean;
  /** Key into the assumptions drawer, so the UI can deep-link to the editable input. */
  readonly assumptionKey: string | null;
};

export function assumed<T>(value: T, assumptionKey: string | null): Assumed<T> {
  return { value, dependsOnAssumption: assumptionKey !== null, assumptionKey };
}

export function plain<T>(value: T): Assumed<T> {
  return { value, dependsOnAssumption: false, assumptionKey: null };
}

/* ────────────────────────────── shared shapes ────────────────────────────── */

export type BadgeTone = 'neutral' | 'ok' | 'warn' | 'late' | 'info';

export type Badge = {
  readonly label: Text;
  readonly tone: BadgeTone;
};

export type StatTileModel = {
  readonly label: Text;
  /** Already formatted. `"unknown"` when genuinely unknown — never `"$0.00"`. */
  readonly value: Text;
  readonly caption: Text | null;
  readonly tone: BadgeTone;
  readonly dependsOnAssumption: boolean;
  readonly assumptionKey: string | null;
};

export type TableColumn = {
  readonly key: string;
  readonly label: Text;
  readonly align: 'left' | 'right';
  readonly numericLike: boolean;
};

export type TableRow = {
  readonly id: string;
  readonly cells: Readonly<Record<string, Text>>;
  readonly tone: BadgeTone;
  readonly href: string | null;
};

export type TableModel = {
  readonly columns: readonly TableColumn[];
  readonly rows: readonly TableRow[];
  readonly emptyMessage: Text;
};

export const EMPTY_TABLE: TableModel = {
  columns: [], rows: [], emptyMessage: 'Nothing here yet.',
};

export type EmptyStateModel = {
  readonly title: Text;
  readonly body: Text;
  readonly actionLabel: Text | null;
  readonly actionHref: string | null;
};

export type ErrorStateModel = {
  readonly title: Text;
  readonly body: Text;
  readonly recoverable: boolean;
  readonly startOverHref: string;
};

/** A citation rendered next to a rulebook constant. */
export type CitationModel = {
  readonly label: Text;
  readonly source: string;
  readonly lastVerified: string;
  readonly provenance: ProvenanceKind;
  readonly note: Text | null;
};

/** One evidence artifact as the operator sees it. Never a conclusion. */
export type EvidenceCardModel = {
  readonly evidenceId: string;
  readonly channelLabel: Text;
  readonly questionLabel: Text;
  readonly summary: Text;
  readonly observedOn: Day;
  readonly issuedOn: Day | null;
  readonly reliability: Text;
  readonly confirming: Text;
  readonly superseded: boolean;
  readonly contradicted: boolean;
  readonly costLabel: Text;
};

/** One ranked hypothesis. The output is always a RANKED LIST, never a single asserted cause. */
export type HypothesisCardModel = {
  readonly hypothesisId: string;
  readonly title: Text;
  readonly plainLanguage: Text;
  readonly confidenceLabel: Text;
  readonly rank: number;
  readonly supportingEvidenceIds: readonly string[];
  readonly discriminatingQuestion: Text | null;
  readonly dismissed: boolean;
  readonly pinned: boolean;
};

/** The propose-only gate, rendered. `SubmitApprovedProposal` is the only executing step. */
export type ProposalCardModel = {
  readonly proposalId: string;
  readonly title: Text;
  readonly rationale: Text;
  readonly proposedOn: Day;
  readonly decisionLabel: Text;
  readonly canApprove: boolean;
  readonly canSubmit: boolean;
};

export type WorkItemModel = {
  readonly workItemId: string;
  readonly title: Text;
  readonly why: Text;
  readonly due: Day;
  readonly dismissed: boolean;
  readonly snoozed: boolean;
  readonly href: string | null;
};

export type PageHeader = {
  readonly title: Text;
  readonly subtitle: Text | null;
  readonly syntheticDataNotice: boolean;
};

/** Every screen renders one of these. */
export type ScreenModel<T> = {
  readonly header: PageHeader;
  readonly body: T | null;
  readonly empty: EmptyStateModel | null;
  readonly error: ErrorStateModel | null;
};

export function screen<T>(header: PageHeader, body: T): ScreenModel<T> {
  return { header, body, empty: null, error: null };
}

export function emptyScreen<T>(header: PageHeader, empty: EmptyStateModel): ScreenModel<T> {
  return { header, body: null, empty, error: null };
}

export const SYNTHETIC_DATA_NOTICE =
  'Every payer, plan, person, practice and claim in this sandbox is invented. No real patient '
  + 'data is used anywhere.';

export const NOT_AFFILIATED_NOTICE =
  'Panelist is not affiliated with, endorsed by, or sponsored by any platform named. '
  + 'All marks belong to their owners.';
