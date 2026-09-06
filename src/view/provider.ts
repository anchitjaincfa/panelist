/**
 * A5 — provider profile, CAQH, work-history gaps, document vault, expirables radar.
 *
 * NO ARITHMETIC IN THIS FILE. Every number and every date string is computed and formatted in
 * `src/engine/provider.ts`; this file owns the SHAPES, selects among them, and does the pure
 * string work (templating a user-supplied gap reason, mapping a tone to a chip).
 *
 * `engine/provider.ts` imports the model types from here with `import type`, which madge is
 * configured to ignore, so the value edge runs one way only: view -> engine.
 *
 * DEA/CDS applies ONLY to prescribers. A screen that asks an LCSW for a DEA number is
 * instantly wrong to a domain reader — `deaApplicable` exists so nobody renders that field.
 */
import type { WorldState } from '../core/world';
import { providerScreenModel, providerScreenModels } from '../engine/provider';
import { providerDemoWorld } from '../fixtures/provider/world';
import type { PageHeader, ScreenModel, StatTileModel, Text } from './primitives';
import { SYNTHETIC_DATA_NOTICE } from './primitives';

/* ────────────────────────────── shared display shapes ────────────────────────────── */

export type DateTone = 'ok' | 'warn' | 'late' | 'none';

/** A date, already formatted. `iso` is empty and `display` is `unknown` when there is none. */
export type Dated = {
  readonly iso: string;
  /** e.g. `"Aug 8, 2026"`. */
  readonly display: Text;
  /** e.g. `"in 7 days"` / `"12 days ago"` / `""` when there is no date. */
  readonly relative: Text;
  readonly tone: DateTone;
};

export const NO_DATE: Dated = { iso: '', display: 'unknown', relative: '', tone: 'none' };

export type ChipTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'late' | 'info';

/** `none` is not a component tone. Comparison only — no arithmetic. */
export function chipTone(tone: DateTone): ChipTone {
  if (tone === 'ok') return 'ok';
  if (tone === 'warn') return 'warn';
  if (tone === 'late') return 'late';
  return 'neutral';
}

/* ────────────────────────────── profile ────────────────────────────── */

export type LicenseRowModel = {
  readonly documentId: string;
  readonly stateCode: Text;
  readonly licenseNumber: Text;
  readonly expires: Dated;
  readonly isPrimaryState: boolean;
};

export type ProfileFactModel = {
  readonly key: string;
  readonly label: Text;
  readonly value: Text;
  readonly note: Text | null;
  /** True when the value is a user-owned input rather than an observed record column. */
  readonly userSupplied: boolean;
};

export type ProviderProfileView = {
  readonly providerId: string;
  readonly legalName: Text;
  readonly npiLabel: Text;
  readonly npiValid: boolean;
  readonly npiNote: Text;
  /** Organizational NPI. `null` when the practice bills under the individual NPI only. */
  readonly npi2Label: Text | null;
  readonly npi2Note: Text;
  readonly licenseTypeLabel: Text;
  readonly taxonomyLabel: Text;
  readonly licenses: readonly LicenseRowModel[];
  readonly licenseStatesLabel: Text;
  /** FALSE for LCSW/LMFT/LPC/LMHC and non-prescribing psychologists. */
  readonly deaApplicable: boolean;
  readonly deaNote: Text;
  readonly malpracticeLabel: Text;
  readonly malpracticeMeetsMinimum: boolean | null;
  readonly malpracticeNote: Text;
  readonly facts: readonly ProfileFactModel[];
  readonly practiceLocations: readonly ProfileFactModel[];
};

/* ────────────────────────────── CAQH ────────────────────────────── */

export type CaqhFieldRowModel = {
  readonly fieldKey: string;
  readonly label: Text;
  readonly satisfied: boolean;
  readonly sourceLabel: Text;
  readonly requiredByLabels: readonly Text[];
  readonly detail: Text | null;
};

export type CaqhSectionRowModel = {
  readonly sectionKey: string;
  readonly label: Text;
  readonly blurb: Text;
  readonly complete: boolean;
  readonly blocking: boolean;
  readonly whatIsMissing: Text | null;
  /** The operator ticked `CompleteCaqhSection`. Separate from the fields actually being there. */
  readonly markedCompleteInCaqh: boolean;
  /** False for the three sections the frozen `CaqhSection` union has no code for. */
  readonly hasStoredCode: boolean;
  readonly fieldsCompleteLabel: Text;
  readonly fields: readonly CaqhFieldRowModel[];
};

export type StalledApplicationModel = {
  readonly applicationId: string;
  readonly payerLabel: Text;
  readonly routeLabel: Text;
  readonly submittedOn: Dated;
  readonly ageLabel: Text;
  readonly medianLabel: Text;
  readonly overdue: boolean;
};

export type CaqhView = {
  readonly sections: readonly CaqhSectionRowModel[];
  readonly sectionsCompleteLabel: Text;
  readonly caqhProviderIdLabel: Text;
  readonly lastAttested: Dated;
  /** 120-day attestation cycle. A lapse blocks new applications and can trigger denials. */
  readonly attestationDue: Dated;
  readonly attestationRule: Text;
  readonly attestationCycleLabel: Text;
  readonly attestationLapsed: boolean;
  readonly attestationCountdownLabel: Text;
  /** What a lapse DOES, not just when it happens. */
  readonly lapseConsequences: readonly Text[];
  /** If you re-attest today, this is the next due date. */
  readonly ifAttestedTodayDue: Dated;
  readonly authorizedPayerLabels: readonly Text[];
  readonly unauthorizedPayerLabels: readonly Text[];
  /** Plans that never read CAQH: a missing authorization there explains nothing. */
  readonly caqhIrrelevantPayerLabels: readonly Text[];
  /** Payer authorization inside CAQH is opt-in per plan: the top silent-stall cause. */
  readonly authorizationWarning: Text | null;
  readonly stalledByAuthorization: readonly StalledApplicationModel[];
  readonly tiles: readonly StatTileModel[];
};

/* ────────────────────────────── work history ────────────────────────────── */

export type GapTemplateModel = {
  readonly payerId: string;
  readonly payerLabel: Text;
  /** Still contains `{reason}`. It is filled with words the user typed, never inferred. */
  readonly template: Text;
  readonly maxCharsLabel: Text;
  readonly requiresSignature: boolean;
};

export type WorkHistoryRowModel = {
  readonly rowKey: string;
  readonly employer: Text;
  readonly from: Dated;
  readonly to: Dated | null;
  readonly isGap: boolean;
  readonly gapLengthLabel: Text | null;
  readonly requiresExplanation: boolean;
  readonly explanation: Text | null;
  /** Present on gap rows only. Carried so the UI can dispatch `ExplainWorkHistoryGap`. */
  readonly gapFromIso: string | null;
  readonly gapToIso: string | null;
  /** Tokens for the per-plan templates. Formatted upstream. */
  readonly fromLabel: Text;
  readonly toLabel: Text;
  readonly daysLabel: Text;
  readonly templates: readonly GapTemplateModel[];
};

export type GapDetectorView = {
  readonly rows: readonly WorkHistoryRowModel[];
  readonly rule: Text;
  readonly askRule: Text;
  readonly unexplainedCountLabel: Text;
  readonly timelineStart: Dated;
  readonly timelineStartNote: Text;
  readonly tiles: readonly StatTileModel[];
};

/**
 * Fill one plan's template with the reason the USER TYPED. Pure string replacement — this is
 * the whole "ask and format" step, and it is the reason the product never has to invent a
 * reason of its own. An empty answer leaves the token visible rather than producing a
 * plausible-looking sentence with a hole in it.
 */
export function formatGapExplanation(row: WorkHistoryRowModel, template: Text, answer: string): Text {
  const reason = answer.trim().length === 0 ? '{reason}' : answer.trim();
  return template
    .split('{from}').join(row.fromLabel)
    .split('{to}').join(row.toLabel)
    .split('{days}').join(row.daysLabel)
    .split('{reason}').join(reason);
}

/* ────────────────────────────── document vault ────────────────────────────── */

export type DocumentRowModel = {
  readonly documentId: string;
  readonly kind: string;
  readonly kindLabel: Text;
  readonly label: Text;
  readonly issued: Dated | null;
  readonly expires: Dated | null;
  readonly replaced: boolean;
  readonly removed: boolean;
  readonly statusLabel: Text;
  readonly statusTone: ChipTone;
  /** CAQH field labels this document satisfies. */
  readonly satisfiesLabels: readonly Text[];
  readonly attachedToApplicationIds: readonly string[];
  readonly attachedToLabel: Text;
};

export type MissingDocumentModel = {
  readonly kind: string;
  readonly label: Text;
  readonly why: Text;
};

export type DocumentVaultView = {
  readonly rows: readonly DocumentRowModel[];
  readonly missingRequired: readonly MissingDocumentModel[];
  readonly missingRequiredLabels: readonly Text[];
  readonly prescriberOnlyNote: Text;
  readonly tiles: readonly StatTileModel[];
};

/* ────────────────────────────── expirables radar ────────────────────────────── */

export type MilestoneClashModel = {
  readonly applicationId: string;
  readonly payerLabel: Text;
  readonly milestoneLabel: Text;
  readonly milestone: Dated;
  /** The point of the radar: "11 days before Cascadia's projected committee date". */
  readonly relationLabel: Text;
  readonly severe: boolean;
};

export type ExpirableRowModel = {
  readonly rowKey: string;
  readonly documentId: string | null;
  readonly kindLabel: Text;
  readonly label: Text;
  readonly expires: Dated;
  readonly daysLabel: Text;
  readonly tone: ChipTone;
  readonly consequenceIfLapsed: Text;
  readonly clashes: readonly MilestoneClashModel[];
  readonly headlineLabel: Text;
};

export type ExpirablesRadarView = {
  readonly rows: readonly ExpirableRowModel[];
  readonly milestoneNote: Text;
  readonly noClashLabel: Text;
  readonly tiles: readonly StatTileModel[];
};

/* ────────────────────────────── the screen ────────────────────────────── */

export type ProviderScreenModel = {
  readonly providerId: string;
  readonly displayName: Text;
  readonly licenseTypeLabel: Text;
  readonly today: Dated;
  readonly profile: ProviderProfileView;
  readonly caqh: CaqhView;
  readonly gaps: GapDetectorView;
  readonly vault: DocumentVaultView;
  readonly radar: ExpirablesRadarView;
  readonly tiles: readonly StatTileModel[];
};

export const PROVIDER_HEADER: PageHeader = {
  title: 'Provider profile',
  subtitle: 'The record every payer reads before they say yes.',
  syntheticDataNotice: true,
};

export function providerScreens(state: WorldState): readonly ProviderScreenModel[] {
  return providerScreenModels(state);
}

export function providerModel(state: WorldState, providerId: string): ProviderScreenModel | null {
  return providerScreenModel(state, providerId);
}

export function providerProfileView(
  state: WorldState,
  providerId: string,
): ProviderProfileView | null {
  return providerScreenModel(state, providerId)?.profile ?? null;
}

export function caqhView(state: WorldState, providerId: string): CaqhView | null {
  return providerScreenModel(state, providerId)?.caqh ?? null;
}

export function gapDetectorView(state: WorldState, providerId: string): GapDetectorView | null {
  return providerScreenModel(state, providerId)?.gaps ?? null;
}

export function documentVaultView(state: WorldState, providerId: string): DocumentVaultView | null {
  return providerScreenModel(state, providerId)?.vault ?? null;
}

export function expirablesRadarView(
  state: WorldState,
  providerId: string,
): ExpirablesRadarView | null {
  return providerScreenModel(state, providerId)?.radar ?? null;
}

export function providerScreen(
  state: WorldState,
  providerId: string,
): ScreenModel<ProviderScreenModel> {
  const body = providerScreenModel(state, providerId);
  if (body === null) {
    return {
      header: PROVIDER_HEADER,
      body: null,
      empty: {
        title: 'No provider record yet',
        body: SYNTHETIC_DATA_NOTICE,
        actionLabel: null,
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: PROVIDER_HEADER, body, empty: null, error: null };
}

/**
 * The compiled-in provider world, shaped for the screen.
 *
 * `WorldProvider` currently hands the UI a `WorldSpec` rather than a reduced `WorldState`, so
 * the provider screen reads the compiled-in demo world. When `useWorld()` returns
 * `{state, dispatch, today}` this becomes `providerScreens(state)` and nothing else changes:
 * the models, and every string in them, are already computed the same way.
 */
const DEMO_WORLD: WorldState = providerDemoWorld();

export function demoProviderScreens(): readonly ProviderScreenModel[] {
  return providerScreens(DEMO_WORLD);
}

export function demoProviderScreen(providerId: string): ScreenModel<ProviderScreenModel> {
  return providerScreen(DEMO_WORLD, providerId);
}
