/**
 * A7 — landing, free readiness check, replay history, share UX, version banner, all
 * empty/error states.
 * VIEW STUB with FINAL SIGNATURES. NO ARITHMETIC IN THIS FILE.
 *
 * A corrupt hash, an oversized payload or a rulesVersion mismatch each render a RECOVERABLE
 * screen with "start over" — never a blank page.
 */
import type { WorldState } from '../core/world';
import type {
  Day, EmptyStateModel, ErrorStateModel, PageHeader, ScreenModel, Text,
} from './primitives';
import { NOT_AFFILIATED_NOTICE, SYNTHETIC_DATA_NOTICE } from './primitives';

export type ScenarioCardModel = {
  readonly scenarioId: string;
  readonly href: string;
  readonly title: Text;
  readonly blurb: Text;
  readonly isDefault: boolean;
};

export type LandingView = {
  readonly headline: Text;
  readonly subhead: Text;
  readonly scenarios: readonly ScenarioCardModel[];
  readonly syntheticNotice: Text;
  readonly notAffiliatedNotice: Text;
};

export type ReadinessQuestionModel = {
  readonly questionKey: string;
  readonly prompt: Text;
  readonly kind: 'bool' | 'int' | 'text' | 'date' | 'choice';
  readonly choices: readonly { readonly value: string; readonly label: Text }[];
  readonly answered: boolean;
  readonly answerLabel: Text | null;
};

export type ReadinessResultModel = {
  readonly headline: Text;
  readonly blockers: readonly Text[];
  readonly nextSteps: readonly Text[];
  readonly isComplete: boolean;
  readonly caveat: Text;
};

export type ReadinessCheckView = {
  readonly questions: readonly ReadinessQuestionModel[];
  readonly result: ReadinessResultModel | null;
};

export type ReplayEntryModel = {
  readonly index: number;
  readonly kindLabel: Text;
  readonly summary: Text;
  readonly onDay: Day;
  readonly rejected: boolean;
  readonly rejectionLabel: Text | null;
};

export type ReplayHistoryView = {
  readonly entries: readonly ReplayEntryModel[];
  readonly eventCountLabel: Text;
  readonly daysAdvancedLabel: Text;
  /** The download is REPLAY HISTORY of sandbox actions. It is not a compliance record. */
  readonly notAComplianceRecordNotice: Text;
};

export type ShareView = {
  readonly url: string;
  readonly encodedSizeLabel: Text;
  readonly withinLimits: boolean;
  readonly limitNotice: Text;
};

export type VersionBannerView = {
  readonly show: boolean;
  readonly linkRulesVersion: string;
  readonly currentRulesVersion: string;
  readonly message: Text;
  readonly replayActionLabel: Text;
};

const HEADER: PageHeader = {
  title: 'Panelist',
  subtitle: 'Own your panel.',
  syntheticDataNotice: false,
};

export function landingView(): LandingView {
  return {
    headline: 'Own your panel.',
    subhead:
      'The first 180 days of a therapy practice’s insurance life: get credentialed under '
      + 'your own NPI and tax ID, find out why money is stuck, and decide whether holding your '
      + 'own contract beats joining a platform.',
    scenarios: [],
    syntheticNotice: SYNTHETIC_DATA_NOTICE,
    notAffiliatedNotice: NOT_AFFILIATED_NOTICE,
  };
}

export function readinessCheckView(state: WorldState): ReadinessCheckView {
  void state;
  return { questions: [], result: null };
}

export function replayHistoryView(state: WorldState): ReplayHistoryView {
  void state;
  return {
    entries: [],
    eventCountLabel: 'unknown',
    daysAdvancedLabel: 'unknown',
    notAComplianceRecordNotice:
      'This file replays what you did in this sandbox. It is not a compliance record.',
  };
}

export function shareView(state: WorldState, encodedLength: number): ShareView {
  void state;
  void encodedLength;
  return {
    url: '',
    encodedSizeLabel: 'unknown',
    withinLimits: true,
    limitNotice: 'A shared link holds at most 500 events and 730 advanced days.',
  };
}

export function versionBannerView(
  state: WorldState,
  linkRulesVersion: string,
): VersionBannerView {
  return {
    show: linkRulesVersion !== state.meta.rulesVersion,
    linkRulesVersion,
    currentRulesVersion: state.meta.rulesVersion,
    message: 'This link was made under an older rulebook.',
    replayActionLabel: 'Replay under current rules',
  };
}

export function corruptLinkError(): ErrorStateModel {
  return {
    title: 'That link did not decode',
    body: 'The shared state was corrupt, too large, or from an incompatible version. Nothing '
      + 'was lost — you can start over from a demo.',
    recoverable: true,
    startOverHref: '/demo/solo-lmft-tulsa',
  };
}

export function coldStartEmpty(): EmptyStateModel {
  return {
    title: 'Nothing in Panelist yet',
    body: 'No data here does not mean no data at your practice. Import a roster and an '
      + 'evidence bundle to get a real first task.',
    actionLabel: 'Import',
    actionHref: null,
  };
}

export function publicScreen(): ScreenModel<LandingView> {
  return { header: HEADER, body: landingView(), empty: null, error: null };
}
