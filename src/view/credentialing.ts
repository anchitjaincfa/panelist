/**
 * A1 — credentialing. View models.
 *
 * The signatures and returned SHAPES declared by Foundation are frozen; additions below are
 * additive only. NO ARITHMETIC IN THIS FILE — every number arrives already formatted from
 * `engine/format.ts` by way of `engine/credentialing.ts`, and this module only re-shapes,
 * compares and concatenates.
 */
import type { WorldState } from '../core/world';
import { credentialingReport } from '../engine/credentialing';
import { credentialingFixtureWorld } from '../fixtures/credentialing/world';
import type {
  ApplicationReport, BlockerReport, CredentialingReport, FirstDollarReport,
  FollowUpPlanReport, PanelClosurePacketReport, RecredentialEntryReport, ReportDay, ReportStat,
  StallReport,
} from '../fixtures/credentialing/report';
import type {
  Badge, BadgeTone, Day, EmptyStateModel, PageHeader, ScreenModel, StatTileModel, TableModel,
  TableRow, Text,
} from './primitives';
import { day, EMPTY_TABLE, NO_DAY, SYNTHETIC_DATA_NOTICE } from './primitives';

export type PipelineStageModel = {
  readonly stageKey: string;
  readonly label: Text;
  readonly applicationIds: readonly string[];
  readonly countLabel: Text;
  readonly medianAgeLabel: Text;
  readonly badge: Badge | null;
};

export type ApplicationRowModel = {
  readonly applicationId: string;
  readonly payerLabel: Text;
  readonly productLabel: Text;
  readonly routeLabel: Text;
  readonly grainLabel: Text;
  readonly stageLabel: Text;
  readonly submittedOn: Day;
  readonly ageLabel: Text;
  readonly expectedByP50: Day;
  readonly expectedByP90: Day;
  readonly stalled: boolean;
  readonly stallReason: Text | null;
  readonly missingDocumentLabels: readonly Text[];
};

export type PipelineView = {
  readonly stages: readonly PipelineStageModel[];
  readonly applications: readonly ApplicationRowModel[];
  readonly tiles: readonly StatTileModel[];
};

export type ReadinessItemModel = {
  readonly itemKey: string;
  readonly label: Text;
  readonly satisfied: boolean;
  readonly blocking: boolean;
  readonly whatToDo: Text;
  readonly href: string | null;
};

export type ReadinessView = {
  readonly items: readonly ReadinessItemModel[];
  readonly summary: Text;
  readonly blockingCountLabel: Text;
};

export type FirstDollarView = {
  readonly headline: Text;
  readonly perPayer: TableModel;
  readonly caveat: Text;
};

export type RecredentialEntryModel = {
  readonly applicationId: string;
  readonly payerLabel: Text;
  readonly dueOn: Day;
  readonly basisLabel: Text;
};

export type RecredentialCalendarView = {
  readonly entries: readonly RecredentialEntryModel[];
  readonly rule: Text;
};

export type PanelClosurePacketView = {
  readonly payerLabel: Text;
  readonly productLabel: Text;
  /** Generated on SUSPICION, and the packet says so (CONTRACT §5.19). */
  readonly suspicionNotice: Text;
  readonly sections: readonly { readonly heading: Text; readonly body: Text }[];
  readonly citedEvidenceIds: readonly string[];
};

/* ────────────────────────────── additive models ────────────────────────────── */

export type StallRowModel = {
  readonly applicationId: string;
  readonly payerLabel: Text;
  readonly stageLabel: Text;
  readonly ageInStageLabel: Text;
  readonly stageP50Label: Text;
  readonly stageP90Label: Text;
  readonly multipleOfMedianLabel: Text;
  readonly moneyWaitingLabel: Text;
  readonly claimsWaitingLabel: Text;
  readonly whatToDo: Text;
  readonly nextFollowUpOn: Day;
  readonly tone: BadgeTone;
};

export type StallView = {
  readonly rows: readonly StallRowModel[];
  readonly note: Text;
};

export type PayerReadinessModel = {
  readonly payerId: string;
  readonly payerLabel: Text;
  readonly providerLabel: Text;
  readonly routeLabel: Text;
  readonly summary: Text;
  readonly blockerCountLabel: Text;
  readonly daysToFirstDollarLabel: Text;
  /** Cheapest unblock FIRST. */
  readonly blockers: readonly ReadinessItemModel[];
  readonly satisfied: readonly ReadinessItemModel[];
};

export type FollowUpView = {
  readonly plans: readonly FollowUpPlanReport[];
  readonly whoDoesTheWork: Text;
};

/**
 * The report for the demonstration world.
 *
 * `app/**` may not import `engine/**` directly (Boundary 2), and `WorldProvider` does not yet
 * hand the UI a live `WorldState` — CONTRACT §5.17's `useWorld()` returning `{state, dispatch,
 * today}` is still Foundation's TODO(f2). Until it does, the screens render THIS world, which
 * is computed from the A1 fixture through `engine/step` on every call. Swapping it for
 * `credentialingReport(useWorld().state)` is a one-line change in each screen.
 */
export function credentialingDemoReport(): CredentialingReport {
  return credentialingReport(credentialingFixtureWorld());
}

/* ────────────────────────────── shared shaping ────────────────────────────── */

const HEADER: PageHeader = {
  title: 'Credentialing',
  subtitle: 'Applications, stalls and the road to your first dollar.',
  syntheticDataNotice: true,
};

const EMPTY: EmptyStateModel = {
  title: 'No applications yet',
  body: SYNTHETIC_DATA_NOTICE,
  actionLabel: 'Start an application',
  actionHref: null,
};

function asDay(d: ReportDay): Day {
  if (!d.known) return NO_DAY;
  return day(d.iso, d.display, d.fromToday);
}

function tileOf(s: ReportStat): StatTileModel {
  return {
    label: s.label,
    value: s.value,
    caption: s.detail,
    tone: s.tone === 'none' ? 'neutral' : s.tone,
    dependsOnAssumption: false,
    assumptionKey: null,
  };
}

function badgeFor(a: ApplicationReport): Badge | null {
  if (a.terminal) return { label: a.stageLabel, tone: 'neutral' };
  if (a.blocked) return { label: 'Waiting on you', tone: 'late' };
  if (a.severelyStalled) return { label: 'Stalled', tone: 'late' };
  if (a.stalled) return { label: 'Past the 90th percentile', tone: 'warn' };
  return null;
}

function blockerItem(b: BlockerReport, satisfied: boolean): ReadinessItemModel {
  return {
    itemKey: b.blockerKey,
    label: b.label,
    satisfied,
    blocking: b.blocking,
    whatToDo: b.whatToDo,
    href: null,
  };
}

function applicationRow(a: ApplicationReport): ApplicationRowModel {
  return {
    applicationId: a.applicationId,
    payerLabel: a.payerLabel,
    productLabel: a.productId,
    routeLabel: a.routeLabel,
    grainLabel: a.grainLabel,
    stageLabel: a.stageIsInferred ? `${a.stageLabel} (estimated)` : a.stageLabel,
    submittedOn: asDay(a.submittedOn),
    ageLabel: a.ageLabel,
    expectedByP50: asDay(a.expectedByP50),
    expectedByP90: asDay(a.expectedByP90),
    stalled: a.stalled || a.severelyStalled,
    stallReason: a.stallReason,
    missingDocumentLabels: a.missingDocumentLabels,
  };
}

function stallRow(s: StallReport): StallRowModel {
  return {
    applicationId: s.applicationId,
    payerLabel: s.payerLabel,
    stageLabel: s.stageLabel,
    ageInStageLabel: s.ageInStageLabel,
    stageP50Label: s.stageP50Label,
    stageP90Label: s.stageP90Label,
    multipleOfMedianLabel: s.multipleOfMedianLabel,
    moneyWaitingLabel: s.moneyWaitingLabel,
    claimsWaitingLabel: s.claimsWaitingLabel,
    whatToDo: s.whatToDo,
    nextFollowUpOn: asDay(s.nextFollowUpOn),
    tone: s.severity === 'severe' ? 'late' : 'warn',
  };
}

function firstDollarTable(rows: readonly FirstDollarReport[]): TableModel {
  const tableRows: TableRow[] = rows.map((r) => ({
    id: r.key,
    cells: {
      rank: String(r.rank),
      payer: r.payerLabel,
      grain: r.grainLabel,
      days: r.totalDaysLabel,
      on: r.firstDollarOn.display,
    },
    tone: r.totalDays === null ? 'neutral' : 'info',
    href: null,
  }));
  return {
    columns: [
      { key: 'rank', label: '#', align: 'right', numericLike: true },
      { key: 'payer', label: 'Plan', align: 'left', numericLike: false },
      { key: 'grain', label: 'Grain', align: 'left', numericLike: false },
      { key: 'days', label: 'Days to first dollar', align: 'right', numericLike: true },
      { key: 'on', label: 'Projected', align: 'right', numericLike: true },
    ],
    rows: tableRows,
    emptyMessage: 'No application is live, so no first dollar can be projected.',
  };
}

/* ────────────────────────────── the frozen views ────────────────────────────── */

export function pipelineView(state: WorldState): PipelineView {
  const report = credentialingReport(state);
  return pipelineViewOf(report);
}

export function pipelineViewOf(report: CredentialingReport): PipelineView {
  const byId: Record<string, ApplicationReport> = {};
  for (const a of report.applications) byId[a.applicationId] = a;
  return {
    stages: report.stages.map((s) => {
      const first = s.applicationIds.length === 0 ? null : byId[s.applicationIds[0] ?? ''] ?? null;
      return {
        stageKey: s.stageKey,
        label: s.label,
        applicationIds: s.applicationIds,
        countLabel: s.countLabel,
        medianAgeLabel: s.medianAgeLabel,
        badge: first === null ? null : badgeFor(first),
      };
    }),
    applications: report.applications.map(applicationRow),
    tiles: report.tiles.map(tileOf),
  };
}

export function readinessView(state: WorldState): ReadinessView {
  return readinessViewOf(credentialingReport(state));
}

export function readinessViewOf(report: CredentialingReport): ReadinessView {
  const items: ReadinessItemModel[] = [];
  const summaries: string[] = [];
  let blocking = 0;
  for (const r of report.readiness) {
    if (r.blockers.length === 0) continue;
    summaries.push(r.summary);
    for (const b of r.blockers) {
      items.push({
        itemKey: `${r.providerId}|${r.payerId}|${b.blockerKey}`,
        label: `${r.payerLabel}: ${b.label}`,
        satisfied: false,
        blocking: b.blocking,
        whatToDo: b.whatToDo,
        href: null,
      });
      if (b.blocking) blocking = blocking + 1;
    }
  }
  return {
    items,
    summary: summaries.length === 0
      ? 'Nothing is blocking any application today.'
      : summaries.join(' '),
    blockingCountLabel: String(blocking),
  };
}

/** One ordered blocker list per payer, cheapest unblock first. */
export function payerReadinessOf(report: CredentialingReport): readonly PayerReadinessModel[] {
  return report.readiness.map((r) => ({
    payerId: r.payerId,
    payerLabel: r.payerLabel,
    providerLabel: r.providerLabel,
    routeLabel: r.routeLabel,
    summary: r.summary,
    blockerCountLabel: r.blockerCountLabel,
    daysToFirstDollarLabel: r.daysToFirstDollarLabel,
    blockers: r.blockers.map((b) => blockerItem(b, false)),
    satisfied: r.satisfied.map((b) => blockerItem(b, true)),
  }));
}

export function stallViewOf(report: CredentialingReport): StallView {
  return {
    rows: report.stalls.map(stallRow),
    note: 'Ranked by the money already filed and waiting behind each file, then by how far past '
      + 'the median that state has run.',
  };
}

export function firstDollarView(state: WorldState): FirstDollarView {
  return firstDollarViewOf(credentialingReport(state));
}

export function firstDollarViewOf(report: CredentialingReport): FirstDollarView {
  const first = report.firstDollar.length === 0 ? null : report.firstDollar[0] ?? null;
  return {
    headline: first === null
      ? 'unknown'
      : `${first.payerLabel} is the soonest first dollar, at ${first.totalDaysLabel}.`,
    perPayer: report.firstDollar.length === 0 ? EMPTY_TABLE : firstDollarTable(report.firstDollar),
    caveat: 'Processing standards are payer-published targets, not promises.',
  };
}

export function recredentialCalendarView(state: WorldState): RecredentialCalendarView {
  return recredentialCalendarViewOf(credentialingReport(state));
}

export function recredentialCalendarViewOf(
  report: CredentialingReport,
): RecredentialCalendarView {
  return {
    entries: report.recredential.map((e: RecredentialEntryReport) => ({
      applicationId: e.entryKey,
      payerLabel: e.subjectLabel,
      dueOn: asDay(e.dueOn),
      basisLabel: e.basisLabel,
    })),
    rule: 'NCQA recredentialing every 36 months.',
  };
}

export function panelClosurePacketView(
  state: WorldState,
  payerId: string,
  productId: string,
): PanelClosurePacketView {
  return panelClosurePacketViewOf(credentialingReport(state), payerId, productId);
}

export function panelClosurePacketViewOf(
  report: CredentialingReport,
  payerId: string,
  productId: string,
): PanelClosurePacketView {
  let match: PanelClosurePacketReport | null = null;
  for (const p of report.packets) {
    if (p.payerId === payerId && p.productId === productId) match = p;
  }
  if (match === null) {
    return {
      payerLabel: payerId,
      productLabel: productId,
      suspicionNotice: report.notes.panelClosureSuspicion,
      sections: [],
      citedEvidenceIds: [],
    };
  }
  return {
    payerLabel: match.payerLabel,
    productLabel: match.productId,
    suspicionNotice: match.suspicionNotice,
    sections: match.sections,
    citedEvidenceIds: match.citedEvidenceIds,
  };
}

export function followUpViewOf(report: CredentialingReport): FollowUpView {
  const plans: readonly FollowUpPlanReport[] = report.followUps;
  return { plans, whoDoesTheWork: report.notes.followUpOwnership };
}

export function applicationDetailView(
  state: WorldState,
  applicationId: string,
): ApplicationRowModel | null {
  const report = credentialingReport(state);
  for (const a of report.applications) {
    if (a.applicationId === applicationId) return applicationRow(a);
  }
  return null;
}

export function nextDeadline(state: WorldState): Day {
  return nextDeadlineOf(credentialingReport(state));
}

export function nextDeadlineOf(report: CredentialingReport): Day {
  let best: ReportDay | null = null;
  for (const e of report.recredential) {
    if (!e.dueOn.known) continue;
    if (e.dueOn.fromToday < 0) continue;
    if (best === null || e.dueOn.fromToday < best.fromToday) best = e.dueOn;
  }
  for (const p of report.followUps) {
    if (!p.nextDueOn.known) continue;
    if (p.nextDueOn.fromToday < 0) continue;
    if (best === null || p.nextDueOn.fromToday < best.fromToday) best = p.nextDueOn;
  }
  return best === null ? NO_DAY : asDay(best);
}

export function credentialingScreen(state: WorldState): ScreenModel<PipelineView> {
  const body = pipelineView(state);
  if (body.applications.length === 0) {
    return { header: HEADER, body: null, empty: EMPTY, error: null };
  }
  return { header: HEADER, body, empty: null, error: null };
}
