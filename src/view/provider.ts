/**
 * A5 — provider profile, CAQH, document vault, expirables.
 * VIEW STUB with FINAL SIGNATURES. NO ARITHMETIC IN THIS FILE.
 *
 * DEA/CDS applies ONLY to prescribers. A screen that asks an LCSW for a DEA number is
 * instantly wrong to a domain reader — `deaApplicable` exists so nobody renders that field.
 */
import type { WorldState } from '../core/world';
import type {
  Day, PageHeader, ScreenModel, StatTileModel, TableModel, Text,
} from './primitives';
import { EMPTY_TABLE, NO_DAY, SYNTHETIC_DATA_NOTICE } from './primitives';

export type CaqhSectionRowModel = {
  readonly sectionKey: string;
  readonly label: Text;
  readonly complete: boolean;
  readonly blocking: boolean;
  readonly whatIsMissing: Text | null;
};

export type CaqhView = {
  readonly sections: readonly CaqhSectionRowModel[];
  readonly lastAttested: Day;
  /** 120-day attestation cycle. A lapse blocks new applications and can trigger denials. */
  readonly attestationDue: Day;
  readonly attestationRule: Text;
  readonly authorizedPayerLabels: readonly Text[];
  readonly unauthorizedPayerLabels: readonly Text[];
  /** Payer authorization inside CAQH is opt-in per plan: the top silent-stall cause. */
  readonly authorizationWarning: Text | null;
};

export type WorkHistoryRowModel = {
  readonly employer: Text;
  readonly from: Day;
  readonly to: Day | null;
  readonly isGap: boolean;
  readonly gapLengthLabel: Text | null;
  readonly requiresExplanation: boolean;
  readonly explanation: Text | null;
};

export type GapDetectorView = {
  readonly rows: readonly WorkHistoryRowModel[];
  readonly rule: Text;
  readonly unexplainedCountLabel: Text;
};

export type DocumentRowModel = {
  readonly documentId: string;
  readonly kindLabel: Text;
  readonly label: Text;
  readonly issued: Day | null;
  readonly expires: Day | null;
  readonly replaced: boolean;
  readonly attachedToApplicationIds: readonly string[];
};

export type DocumentVaultView = {
  readonly rows: readonly DocumentRowModel[];
  readonly missingRequiredLabels: readonly Text[];
  readonly table: TableModel;
};

export type ExpirableRowModel = {
  readonly documentId: string;
  readonly label: Text;
  readonly expires: Day;
  readonly consequenceIfLapsed: Text;
};

export type ExpirablesRadarView = {
  readonly rows: readonly ExpirableRowModel[];
  readonly tiles: readonly StatTileModel[];
};

export type ProviderProfileView = {
  readonly providerId: string;
  readonly legalName: Text;
  readonly npiLabel: Text;
  readonly npiValid: boolean;
  readonly licenseTypeLabel: Text;
  readonly taxonomyLabel: Text;
  readonly licenses: TableModel;
  /** FALSE for LCSW/LMFT/LPC and non-prescribing psychologists. Do not render DEA fields. */
  readonly deaApplicable: boolean;
  readonly malpracticeLabel: Text;
  readonly malpracticeMeetsMinimum: boolean;
};

const HEADER: PageHeader = {
  title: 'Provider profile',
  subtitle: 'The record every payer reads before they say yes.',
  syntheticDataNotice: true,
};

export function providerProfileView(
  state: WorldState,
  providerId: string,
): ProviderProfileView | null {
  void state;
  void providerId;
  return null;
}

export function caqhView(state: WorldState, providerId: string): CaqhView {
  void state;
  void providerId;
  return {
    sections: [],
    lastAttested: NO_DAY,
    attestationDue: NO_DAY,
    attestationRule: 'CAQH profiles must be re-attested every 120 days.',
    authorizedPayerLabels: [],
    unauthorizedPayerLabels: [],
    authorizationWarning: null,
  };
}

export function gapDetectorView(state: WorldState, providerId: string): GapDetectorView {
  void state;
  void providerId;
  return {
    rows: [],
    rule: 'Work history must be continuous since professional school. Any gap longer than 30 '
      + 'days needs a written explanation.',
    unexplainedCountLabel: 'unknown',
  };
}

export function documentVaultView(state: WorldState): DocumentVaultView {
  void state;
  return { rows: [], missingRequiredLabels: [], table: EMPTY_TABLE };
}

export function expirablesRadarView(state: WorldState): ExpirablesRadarView {
  void state;
  return { rows: [], tiles: [] };
}

export function providerScreen(state: WorldState): ScreenModel<DocumentVaultView> {
  const body = documentVaultView(state);
  if (body.rows.length === 0) {
    return {
      header: HEADER,
      body: null,
      empty: {
        title: 'No documents yet',
        body: SYNTHETIC_DATA_NOTICE,
        actionLabel: 'Add a document',
        actionHref: null,
      },
      error: null,
    };
  }
  return { header: HEADER, body, empty: null, error: null };
}
