/**
 * WHAT A COLD-START IMPORT ACTUALLY CONTAINS.
 *
 * "No data in Panelist" is not "no data at the practice". The cold-start scenario imports a
 * small roster file and a folder of payer artifacts the practice already had, and one row in
 * the roster cannot be resolved by rule — two clinicians share a surname and a service address
 * and the file carries no NPI. A person has to choose.
 *
 * This is a FIXTURE, not a rulebook: nothing here is a cited fact about the world, it is the
 * content of two invented files. `engine/simworld.ts` reads it the way
 * `engine/credentialing.ts` reads `fixtures/credentialing/report.ts`.
 *
 * Every person, practice, address, NPI and payer artifact below is invented.
 */
import { isoDate } from '../core/brand';
import type { IsoDate } from '../core/brand';
import type {
  EvidenceChannel, EvidenceQuestion, LicenseType, PlaceOfService, SubjectRef,
} from '../core/events';
import type {
  GroupId, ImportMappingId, LocationId, ProviderId, Tin,
} from '../core/ids';
import type { EvidenceContent } from '../core/world';
import { fixtureLocation, FIXTURE_NPIS, fullName, practiceName, TAXONOMY_CODES } from './names';

export const ROSTER_FIXTURE_ID = 'roster-two-clinicians';
export const EVIDENCE_FIXTURE_ID = 'evidence-eight-artifacts';

export type ImportedProviderRow = {
  readonly providerId: ProviderId;
  readonly legalName: string;
  readonly npi: string;
  readonly licenseType: LicenseType;
  readonly taxonomyCode: string;
};

export type ImportedLocation = {
  readonly id: LocationId;
  readonly label: string;
  readonly line1: string;
  readonly city: string;
  readonly stateCode: string;
  readonly postalCode: string;
  readonly placeOfService: PlaceOfService;
};

export type ImportedMappingRow = {
  readonly id: ImportMappingId;
  readonly label: string;
  readonly candidates: readonly string[];
  /** True when nothing downstream can be trusted until a person decides. */
  readonly blocking: boolean;
};

export type RosterImportFixture = {
  readonly fixtureId: string;
  readonly groupId: GroupId;
  readonly groupName: string;
  readonly tin: Tin;
  readonly office: ImportedLocation;
  readonly providers: readonly ImportedProviderRow[];
  readonly mappings: readonly ImportedMappingRow[];
};

const OFFICE = fixtureLocation(0);

/**
 * `prv_1` is the owner; `prv_2` is the associate who was added to the group roster and never
 * individually credentialed anywhere. That absence is the scenario's first real task.
 */
const ROSTER: RosterImportFixture = {
  fixtureId: ROSTER_FIXTURE_ID,
  groupId: 'grp_1',
  groupName: practiceName(9),
  tin: 'tin_1',
  office: {
    id: 'loc_1',
    label: OFFICE.label,
    line1: OFFICE.line1,
    city: OFFICE.city,
    stateCode: OFFICE.stateCode,
    postalCode: OFFICE.postalCode,
    placeOfService: '11',
  },
  providers: [
    {
      providerId: 'prv_1',
      legalName: fullName(23),
      npi: FIXTURE_NPIS[5] ?? '',
      licenseType: 'LCSW',
      taxonomyCode: TAXONOMY_CODES['LCSW'] ?? '1041C0700X',
    },
    {
      providerId: 'prv_2',
      legalName: fullName(30),
      npi: FIXTURE_NPIS[6] ?? '',
      licenseType: 'LPC',
      taxonomyCode: TAXONOMY_CODES['LPC'] ?? '101YP2500X',
    },
  ],
  mappings: [
    {
      id: 'map_1',
      label:
        'Row 4 of the roster file gives a surname and a service address that match two people '
        + 'on this roster, and no NPI. Nothing in the file separates them.',
      candidates: ['prv_1', 'prv_2'],
      blocking: true,
    },
    {
      id: 'map_2',
      label:
        'Row 7 carries a name and an email but no licence type, no NPI and no taxonomy. It may '
        + 'not be a clinician at all.',
      candidates: ['prv_1', 'prv_2'],
      blocking: false,
    },
  ],
};

export function rosterImportFixture(fixtureId: string): RosterImportFixture | null {
  return fixtureId === ROSTER.fixtureId ? ROSTER : null;
}

/* ────────────────────────────── the evidence bundle ────────────────────────────── */

/**
 * One artifact in the imported folder. `issuedIso` may PRECEDE the day the folder was
 * imported — these are documents the practice has been sitting on.
 */
export type ImportedArtifact = {
  /** Suffix of the minted `evd_` id, so ids are stable and carry no cause. */
  readonly ordinal: number;
  readonly subject: SubjectRef;
  readonly question: EvidenceQuestion;
  readonly channel: EvidenceChannel;
  readonly locator: string;
  readonly issuedIso: IsoDate | null;
  readonly assertedEffectiveIso: IsoDate | null;
  readonly assertedTermIso: IsoDate | null;
  readonly content: EvidenceContent;
};

export type EvidenceBundleFixture = {
  readonly fixtureId: string;
  readonly artifacts: readonly ImportedArtifact[];
  /**
   * Disagreement ACROSS CHANNELS about the same subject and question. Recorded, never
   * resolved: a contradiction is a thing to decide, not a thing to compute away.
   */
  readonly contradictions: readonly {
    readonly ordinal: number;
    readonly subject: SubjectRef;
    readonly question: EvidenceQuestion;
    readonly artifactOrdinals: readonly number[];
  }[];
};

const PRV1: SubjectRef = { s: 'provider', providerId: 'prv_1' };
const PRV2: SubjectRef = { s: 'provider', providerId: 'prv_2' };
const GRP1: SubjectRef = { s: 'group', groupId: 'grp_1' };

const BUNDLE: EvidenceBundleFixture = {
  fixtureId: EVIDENCE_FIXTURE_ID,
  artifacts: [
    {
      ordinal: 1,
      subject: PRV1,
      question: 'effective_date',
      channel: 'welcome_letter',
      locator: 'imported/northbridge-welcome-letter.pdf',
      issuedIso: isoDate('2025-11-14'),
      assertedEffectiveIso: isoDate('2025-12-01'),
      assertedTermIso: null,
      content: { c: 'effective_date', dateIso: isoDate('2025-12-01') },
    },
    {
      ordinal: 2,
      subject: PRV1,
      question: 'effective_date',
      channel: 'payer_portal',
      locator: 'imported/northbridge-portal-screenshot.png',
      issuedIso: isoDate('2025-12-19'),
      assertedEffectiveIso: isoDate('2026-02-01'),
      assertedTermIso: null,
      // The portal says a DIFFERENT effective date than the welcome letter. Two channels, one
      // subject, one question: that is a contradiction, and nothing here resolves it.
      content: { c: 'effective_date', dateIso: isoDate('2026-02-01') },
    },
    {
      ordinal: 3,
      subject: PRV1,
      question: 'enrollment_status',
      channel: 'payer_portal',
      locator: 'imported/northbridge-portal-screenshot.png',
      issuedIso: isoDate('2025-12-19'),
      assertedEffectiveIso: null,
      assertedTermIso: null,
      content: { c: 'enrollment_state', state: 'approved_not_loaded' },
    },
    {
      ordinal: 4,
      subject: PRV2,
      question: 'enrollment_status',
      channel: 'payer_portal',
      locator: 'imported/northbridge-portal-associate.png',
      issuedIso: isoDate('2025-12-19'),
      assertedEffectiveIso: null,
      assertedTermIso: null,
      // Not "denied" and not "active": the portal simply has no record. An absence is a real
      // observation and is never coerced into a status.
      content: { c: 'enrollment_state', state: 'not_started' },
    },
    {
      ordinal: 5,
      subject: PRV2,
      question: 'application_status',
      channel: 'caqh',
      locator: 'imported/caqh-profile-export.pdf',
      issuedIso: isoDate('2025-12-02'),
      assertedEffectiveIso: null,
      assertedTermIso: null,
      content: { c: 'application_stage', stage: 'unknown' },
    },
    {
      ordinal: 6,
      subject: PRV2,
      question: 'enrollment_status',
      channel: 'nppes',
      locator: 'imported/nppes-lookup.txt',
      issuedIso: isoDate('2025-10-08'),
      assertedEffectiveIso: null,
      assertedTermIso: null,
      // NPPES knows the NPI exists. It knows nothing about any payer's panel.
      content: { c: 'no_information', reason: 'rep_could_not_find' },
    },
    {
      ordinal: 7,
      subject: GRP1,
      question: 'delegation_status',
      channel: 'roster_file',
      locator: 'imported/roster-acknowledgement.csv',
      issuedIso: isoDate('2025-11-03'),
      assertedEffectiveIso: null,
      assertedTermIso: null,
      // Whether the plan delegates credentialing to this group is not stated on the file.
      content: { c: 'delegation', delegated: 'unknown' },
    },
    {
      ordinal: 8,
      subject: GRP1,
      question: 'roster_load_status',
      channel: 'operator_manual',
      locator: 'imported/front-desk-notes.txt',
      issuedIso: null,
      assertedEffectiveIso: null,
      assertedTermIso: null,
      content: { c: 'roster_load', loadedOnIso: 'unknown' },
    },
  ],
  contradictions: [
    {
      ordinal: 1,
      subject: PRV1,
      question: 'effective_date',
      artifactOrdinals: [1, 2],
    },
  ],
};

export function evidenceBundleFixture(fixtureId: string): EvidenceBundleFixture | null {
  return fixtureId === BUNDLE.fixtureId ? BUNDLE : null;
}
