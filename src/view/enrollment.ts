/**
 * A2 — enrollment grain, denial triage, investigations, work queue.
 * VIEW STUB with FINAL SIGNATURES. NO ARITHMETIC IN THIS FILE.
 *
 * Reasoning produces RANKED HYPOTHESES, never a single asserted causal chain. "Insufficient
 * evidence" is a
 * first-class output and must be renderable.
 */
import type { WorldState } from '../core/world';
import type {
  Day, EvidenceCardModel, HypothesisCardModel, PageHeader, ScreenModel, StatTileModel,
  TableModel, Text, WorkItemModel,
} from './primitives';
import { EMPTY_TABLE, NO_DAY, SYNTHETIC_DATA_NOTICE } from './primitives';

export type GrainRowModel = {
  readonly grainKey: string;
  readonly providerLabel: Text;
  readonly payerLabel: Text;
  readonly productLabel: Text;
  readonly tinLabel: Text;
  readonly locationLabel: Text;
  readonly stateLabel: Text;
  readonly effectiveFrom: Day;
  /** Rendered as the payer states it: INCLUSIVE. Stored half-open. */
  readonly termDateInclusive: Day | null;
  readonly knownFrom: Day;
  readonly sourceEvidenceIds: readonly string[];
};

export type GrainView = {
  readonly rows: readonly GrainRowModel[];
  readonly tiles: readonly StatTileModel[];
  readonly grainExplanation: Text;
};

export type TriageRowModel = {
  readonly claimId: string;
  readonly dos: Day;
  readonly payerLabel: Text;
  readonly carcLabels: readonly Text[];
  readonly amountAtRisk: Text;
  readonly topHypothesisLabel: Text;
  readonly confidenceLabel: Text;
  readonly abstained: boolean;
  readonly investigationId: string | null;
};

export type TriageView = {
  readonly rows: readonly TriageRowModel[];
  readonly tiles: readonly StatTileModel[];
};

export type DiscriminatingQuestionModel = {
  readonly question: Text;
  readonly channelLabel: Text;
  readonly costLabel: Text;
  readonly wouldSeparate: readonly string[];
  readonly confirmationNote: Text;
};

export type DenialDetailView = {
  readonly claimId: string;
  readonly whatThePayerSaid: Text;
  readonly whatThatDoesNotProve: Text;
  readonly hypotheses: readonly HypothesisCardModel[];
  readonly insufficientEvidence: boolean;
  readonly evidence: readonly EvidenceCardModel[];
  readonly discriminating: readonly DiscriminatingQuestionModel[];
  readonly deadlines: TableModel;
};

export type InvestigationView = {
  readonly investigationId: string;
  readonly title: Text;
  readonly openedOn: Day;
  readonly claimIds: readonly string[];
  readonly claims: TableModel;
  /** SUSPECTED common cause vs CONFIRMED shared defect. A stored operator act, not a threshold. */
  readonly defectLabel: Text;
  readonly isConfirmed: boolean;
  readonly confirmationRequirement: Text;
  readonly hypotheses: readonly HypothesisCardModel[];
  readonly evidence: readonly EvidenceCardModel[];
  readonly resolutionLabel: Text | null;
};

export type ContradictionView = {
  readonly contradictionId: string;
  readonly subjectLabel: Text;
  readonly questionLabel: Text;
  readonly sides: readonly EvidenceCardModel[];
  readonly resolvedLabel: Text | null;
  readonly neverAutoResolvedNotice: Text;
};

export type WorkQueueView = {
  readonly items: readonly WorkItemModel[];
  readonly dismissedItems: readonly WorkItemModel[];
  readonly snoozedItems: readonly WorkItemModel[];
  readonly budgetLabel: Text;
};

const HEADER: PageHeader = {
  title: 'Enrollment & denials',
  subtitle: 'Where the money is stuck, and what would actually tell you why.',
  syntheticDataNotice: true,
};

export function grainView(state: WorldState): GrainView {
  void state;
  return {
    rows: [],
    tiles: [],
    grainExplanation:
      'Enrollment is a fact about (provider x payer x product x TIN x location x date range). '
      + 'A claim joins on its own five values, not on your current TIN or office.',
  };
}

export function triageView(state: WorldState): TriageView {
  void state;
  return { rows: [], tiles: [] };
}

export function denialDetailView(state: WorldState, claimId: string): DenialDetailView | null {
  void state;
  void claimId;
  return null;
}

export function investigationView(
  state: WorldState,
  investigationId: string,
): InvestigationView | null {
  void state;
  void investigationId;
  return null;
}

export function contradictionsView(state: WorldState): readonly ContradictionView[] {
  void state;
  return [];
}

export function workQueueView(state: WorldState): WorkQueueView {
  void state;
  return { items: [], dismissedItems: [], snoozedItems: [], budgetLabel: 'unknown' };
}

export function evidenceInbox(state: WorldState): readonly EvidenceCardModel[] {
  void state;
  return [];
}

export function claimsTable(state: WorldState): TableModel {
  void state;
  return EMPTY_TABLE;
}

export function nextEvidenceArrival(state: WorldState): Day {
  void state;
  return NO_DAY;
}

export function enrollmentScreen(state: WorldState): ScreenModel<TriageView> {
  const body = triageView(state);
  if (body.rows.length === 0) {
    return {
      header: HEADER,
      body: null,
      empty: {
        title: 'Nothing denied yet',
        body: SYNTHETIC_DATA_NOTICE,
        actionLabel: 'Advance the clock',
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: HEADER, body, empty: null, error: null };
}
