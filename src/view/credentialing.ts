/**
 * A1 — credentialing. VIEW STUB with FINAL SIGNATURES.
 *
 * The signatures and returned SHAPES below are frozen: nine breadth agents code against them.
 * The BODIES are placeholders. NO ARITHMETIC IN THIS FILE — every number arrives as a string
 * from `engine/format.ts`.
 */
import type { WorldState } from '../core/world';
import type {
  Badge, Day, EmptyStateModel, PageHeader, ScreenModel, StatTileModel, TableModel, Text,
} from './primitives';
import { EMPTY_TABLE, NO_DAY, SYNTHETIC_DATA_NOTICE } from './primitives';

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

export function pipelineView(state: WorldState): PipelineView {
  void state;
  return { stages: [], applications: [], tiles: [] };
}

export function readinessView(state: WorldState): ReadinessView {
  void state;
  return { items: [], summary: 'unknown', blockingCountLabel: 'unknown' };
}

export function firstDollarView(state: WorldState): FirstDollarView {
  void state;
  return {
    headline: 'unknown',
    perPayer: EMPTY_TABLE,
    caveat: 'Processing standards are payer-published targets, not promises.',
  };
}

export function recredentialCalendarView(state: WorldState): RecredentialCalendarView {
  void state;
  return { entries: [], rule: 'NCQA recredentialing every 36 months.' };
}

export function panelClosurePacketView(
  state: WorldState,
  payerId: string,
  productId: string,
): PanelClosurePacketView {
  void state;
  return {
    payerLabel: payerId,
    productLabel: productId,
    suspicionNotice:
      'This packet documents a SUSPECTED closed panel. Panel status is not knowable from '
      + 'outside; nothing here asserts the panel is closed.',
    sections: [],
    citedEvidenceIds: [],
  };
}

export function applicationDetailView(
  state: WorldState,
  applicationId: string,
): ApplicationRowModel | null {
  void state;
  void applicationId;
  return null;
}

export function nextDeadline(state: WorldState): Day {
  void state;
  return NO_DAY;
}

export function credentialingScreen(state: WorldState): ScreenModel<PipelineView> {
  const body = pipelineView(state);
  if (body.applications.length === 0) {
    return { header: HEADER, body: null, empty: EMPTY, error: null };
  }
  return { header: HEADER, body, empty: null, error: null };
}
