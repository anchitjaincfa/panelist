/**
 * Reasoning + ALL arithmetic for the `provider` domain.
 * A5 — CAQH sections, the 120-day attestation clock, the work-history gap detector, the
 * document vault and the expirables radar.
 *
 * Rules that apply here and are not negotiable:
 *  - `sim/internal/**` is unreachable from this file (Boundary 1, CI-enforced).
 *  - Money is integer cents as a plain `number` here; only `engine/money.ts` may brand it.
 *  - `Math.round` is banned; there is no rounding in this module at all.
 *  - No `Date`, no `Math.random`, no `Intl`. Dates come from `engine/dates.ts`.
 *  - Display strings are produced here via `engine/format.ts`, because `view/` has no
 *    arithmetic and cannot import this file.
 *  - Unknown inputs stay unknown. `malpracticeMeetsMinimum` is `boolean | null`, never a
 *    confident `false` derived from a label nobody could parse.
 *
 * The one thing this module deliberately does NOT do: infer why somebody had a gap in their
 * work history. It detects the gap, asks for the reason, and formats the answer.
 */
import type { EpochDay } from '../core/brand';
import type { AssumptionValue, LicenseType } from '../core/events';
import type { PayerId, ProviderId } from '../core/ids';
import type {
  CaqhProfile, ObservedApplication, ObservedDocument, ObservedProvider, WorldState,
} from '../core/world';
import type { StatTileModel } from '../view/primitives';
import type {
  CaqhFieldRowModel, CaqhSectionRowModel, CaqhView, Dated, DocumentRowModel, DocumentVaultView,
  ExpirableRowModel, ExpirablesRadarView, GapDetectorView, GapTemplateModel, LicenseRowModel,
  MilestoneClashModel, MissingDocumentModel, ProfileFactModel, ProviderProfileView,
  ProviderScreenModel, StalledApplicationModel, WorkHistoryRowModel,
} from '../view/provider';
import type { CaqhFieldDef, CaqhSectionDef } from '../data/rulebook/caqh';
import {
  CAQH_FIELDS, CAQH_READING_ROUTES, CAQH_SECTIONS, GAP_EXPLANATION_TEMPLATES,
  documentKindDef, documentKindLabel, isPrescriber, providerInputKey, requiredDocumentKinds,
} from '../data/rulebook/caqh';
import { payer, payerLabel } from '../data/rulebook/payers';
import {
  CAQH_ATTESTATION_DAYS, MALPRACTICE_MINIMUM_CENTS, WORK_HISTORY_GAP_DAYS,
} from '../data/rulebook/process';
import { addDays, toIso, tryFromIso } from './dates';
import { applicationTimeline } from './credentialing';
import {
  dateDisplay, dayCount, integer, money, pluralize, relativeDays, UNKNOWN,
} from './format';

/* ══════════════════════════════ NPI ══════════════════════════════ */

/**
 * NPI check digit. The Luhn base is the 9-digit NPI base PREFIXED WITH `80840` — textbook
 * 10-digit Luhn produces invalid NPIs, and a domain reader catches that immediately.
 * Returns -1 for anything that is not nine digits.
 */
export function npiCheckDigit(base9: string): number {
  if (base9.length !== 9) return -1;
  const full = `80840${base9}`;
  let sum = 0;
  for (let i = 0; i < full.length; i += 1) {
    const ch = full.charAt(full.length - 1 - i);
    if (ch < '0' || ch > '9') return -1;
    const d = Number(ch);
    if (i % 2 === 0) {
      const doubled = d * 2;
      sum += doubled > 9 ? doubled - 9 : doubled;
    } else {
      sum += d;
    }
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
}

/** Ten digits, first digit 1 or 2, check digit computed over the `80840`-prefixed base. */
export function isValidNpi(npi: string): boolean {
  if (npi.length !== 10) return false;
  const first = npi.charAt(0);
  if (first !== '1' && first !== '2') return false;
  for (let i = 0; i < 10; i += 1) {
    const ch = npi.charAt(i);
    if (ch < '0' || ch > '9') return false;
  }
  const expected = npiCheckDigit(npi.slice(0, 9));
  if (expected < 0) return false;
  return String(expected) === npi.charAt(9);
}

/* ══════════════════════════ malpractice limits ══════════════════════════ */

export type MalpracticeLimits = {
  readonly perOccurrenceCents: number | null;
  readonly aggregateCents: number | null;
  /** `null` means the certificate label did not state limits we could read. Never a guess. */
  readonly meetsMinimum: boolean | null;
};

export const UNKNOWN_LIMITS: MalpracticeLimits = {
  perOccurrenceCents: null, aggregateCents: null, meetsMinimum: null,
};

const AMOUNT_RE = /\$\s*([0-9][0-9,]*)\s*(MM|M|K)?/gi;

/**
 * Read `$1M/$3M`, `$1,000,000 / $3,000,000` or `$1M per occurrence / $3M aggregate` off the
 * certificate label. Two amounts means per-occurrence then aggregate. Anything else is
 * UNKNOWN — a certificate whose limits we cannot read is not a certificate that fails.
 */
export function parseMalpracticeLabel(label: string): MalpracticeLimits {
  const cents: number[] = [];
  AMOUNT_RE.lastIndex = 0;
  for (const m of label.matchAll(AMOUNT_RE)) {
    const digits = (m[1] ?? '').split(',').join('');
    if (digits.length === 0) continue;
    const n = Number(digits);
    if (!Number.isInteger(n)) continue;
    const suffix = (m[2] ?? '').toUpperCase();
    const dollars = suffix === 'M' || suffix === 'MM' ? n * 1_000_000
      : suffix === 'K' ? n * 1_000 : n;
    cents.push(dollars * 100);
  }
  const per = cents[0];
  const agg = cents[1];
  if (per === undefined || agg === undefined) {
    return per === undefined
      ? UNKNOWN_LIMITS
      : { perOccurrenceCents: per, aggregateCents: null, meetsMinimum: null };
  }
  const min = MALPRACTICE_MINIMUM_CENTS.value;
  return {
    perOccurrenceCents: per,
    aggregateCents: agg,
    meetsMinimum: per >= min.perOccurrence && agg >= min.aggregate,
  };
}

/* ══════════════════════════ attestation clock ══════════════════════════ */

export type AttestationClock = {
  readonly lastAttestedOn: EpochDay | null;
  readonly dueOn: EpochDay | null;
  /** Signed. Negative once the profile has lapsed. `null` when never attested. */
  readonly daysRemaining: number | null;
  readonly lapsed: boolean;
  readonly lapsedForDays: number | null;
  /** Re-attest today and this is the next due date. */
  readonly ifAttestedTodayDue: EpochDay;
};

export const ATTESTATION_DAY_ROUNDING = 'exact_integer' as const;

export function attestationClock(caqh: CaqhProfile, today: EpochDay): AttestationClock {
  const cycle = CAQH_ATTESTATION_DAYS.value;
  const ifToday = addDays(today, cycle);
  const last = caqh.lastAttestedOn;
  if (last === null) {
    return {
      lastAttestedOn: null, dueOn: null, daysRemaining: null, lapsed: true,
      lapsedForDays: null, ifAttestedTodayDue: ifToday,
    };
  }
  const dueOn = addDays(last, cycle);
  const remaining = dueOn - today;
  return {
    lastAttestedOn: last,
    dueOn,
    daysRemaining: remaining,
    lapsed: remaining < 0,
    lapsedForDays: remaining < 0 ? -remaining : null,
    ifAttestedTodayDue: ifToday,
  };
}

/** What a lapse DOES. Surfacing the consequence is the point, not the date. */
export const ATTESTATION_LAPSE_CONSEQUENCES: readonly string[] = [
  'A lapsed profile blocks new applications: a plan that reads CAQH cannot pull an '
  + 'un-attested profile, and the application waits without anyone telling you.',
  'It can also trigger denials at plans you are already on, because a plan that '
  + 're-verifies against CAQH treats a lapsed profile as unverified.',
  'Re-attesting restarts the 120-day clock from the day you attest, not from the day it '
  + 'was due.',
];

/* ══════════════════════════ work history gaps ══════════════════════════ */

export type TimelineSegment = {
  readonly employer: string;
  readonly fromDay: EpochDay;
  readonly toDay: EpochDay | null;
  readonly gapExplanation: string | null;
};

export type GapFinding = {
  readonly fromDay: EpochDay;
  readonly toDay: EpochDay;
  readonly days: number;
  readonly requiresExplanation: boolean;
  readonly explanation: string | null;
  /** The leading gap between professional school and the first recorded role. */
  readonly sinceSchool: boolean;
  /** The segment that follows the gap; `null` for a trailing gap. */
  readonly nextEmployer: string | null;
};

function segmentOrder(a: TimelineSegment, b: TimelineSegment): number {
  if (a.fromDay !== b.fromDay) return a.fromDay - b.fromDay;
  const at = a.toDay === null ? Number.MAX_SAFE_INTEGER : a.toDay;
  const bt = b.toDay === null ? Number.MAX_SAFE_INTEGER : b.toDay;
  if (at !== bt) return at - bt;
  return a.employer < b.employer ? -1 : a.employer > b.employer ? 1 : 0;
}

export function timelineSegments(provider: ObservedProvider): readonly TimelineSegment[] {
  const out: TimelineSegment[] = [];
  for (const s of provider.workHistory) {
    const from = tryFromIso(s.fromIso);
    if (from === null) continue;
    const to = s.toIso === null ? null : tryFromIso(s.toIso);
    out.push({
      employer: s.employer,
      fromDay: from,
      toDay: to,
      gapExplanation: s.gapExplanation,
    });
  }
  return out.slice().sort(segmentOrder);
}

/**
 * Every gap longer than the rulebook threshold, measured in whole days between the day after
 * one role ends and the day before the next begins. Overlapping roles never produce a gap.
 *
 * `timelineStart` is the professional-school completion date. Without it the timeline simply
 * starts at the first recorded role and the caller says so — it is not assumed to be
 * continuous, and no reason is ever invented for the part we cannot see.
 */
export function workHistoryGaps(
  provider: ObservedProvider,
  timelineStart: EpochDay | null,
  today: EpochDay,
): readonly GapFinding[] {
  const threshold = WORK_HISTORY_GAP_DAYS.value;
  const segs = timelineSegments(provider);
  const out: GapFinding[] = [];
  if (segs.length === 0) return out;

  let covered: EpochDay | null = timelineStart;
  for (const seg of segs) {
    if (covered !== null) {
      const days = seg.fromDay - covered - 1;
      if (days > threshold) {
        out.push({
          fromDay: addDays(covered, 1),
          toDay: addDays(seg.fromDay, -1),
          days,
          requiresExplanation: true,
          explanation: seg.gapExplanation,
          sinceSchool: timelineStart !== null && covered === timelineStart,
          nextEmployer: seg.employer,
        });
      }
    }
    if (seg.toDay === null) return out; // an open-ended role covers everything after it
    covered = covered === null || seg.toDay > covered ? seg.toDay : covered;
  }

  if (covered !== null) {
    const trailing = today - covered - 1;
    if (trailing > threshold) {
      out.push({
        fromDay: addDays(covered, 1),
        toDay: addDays(today, -1),
        days: trailing,
        requiresExplanation: true,
        explanation: null,
        sinceSchool: false,
        nextEmployer: null,
      });
    }
  }
  return out;
}

/* ══════════════════════════ documents ══════════════════════════ */

export type VaultDocument = {
  readonly doc: ObservedDocument;
  readonly expiresDay: EpochDay | null;
  readonly issuedDay: EpochDay | null;
  readonly active: boolean;
};

function subjectProviderId(doc: ObservedDocument): string | null {
  return doc.subject.s === 'provider' ? doc.subject.providerId : null;
}

export function vaultDocuments(
  state: WorldState,
  providerId: string,
): readonly VaultDocument[] {
  const out: VaultDocument[] = [];
  for (const doc of Object.values(state.observed.documents)) {
    if (subjectProviderId(doc) !== providerId) continue;
    const expiresDay = doc.expiresIso === null ? null : tryFromIso(doc.expiresIso);
    const issuedDay = doc.issuedIso === null ? null : tryFromIso(doc.issuedIso);
    const notExpired = expiresDay === null || expiresDay >= state.meta.today;
    out.push({
      doc,
      expiresDay,
      issuedDay,
      active: doc.removedOn === null && doc.replacedByDocumentId === null && notExpired,
    });
  }
  return out.slice().sort((a, b) => (a.doc.id < b.doc.id ? -1 : a.doc.id > b.doc.id ? 1 : 0));
}

/* ══════════════════════════ application milestones ══════════════════════════ */

const OPEN_STAGES: readonly string[] = [
  'submitted', 'in_review', 'info_requested', 'approved', 'contract_sent',
];

export type Milestone = {
  readonly applicationId: string;
  readonly payerId: PayerId;
  readonly label: string;
  readonly day: EpochDay;
  /** The median projection. Missing this one is materially worse than missing the 90th. */
  readonly severe: boolean;
};

export function providerApplications(
  state: WorldState,
  providerId: string,
): readonly ObservedApplication[] {
  const out: ObservedApplication[] = [];
  for (const app of Object.values(state.observed.applications)) {
    if (app.grain.providerId !== providerId) continue;
    out.push(app);
  }
  return out.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function openApplications(
  state: WorldState,
  providerId: string,
): readonly ObservedApplication[] {
  return providerApplications(state, providerId).filter((a) => OPEN_STAGES.includes(a.stage));
}

/**
 * Projected committee dates for every open application. These are PROJECTIONS — never a date a
 * payer told us — and labelled as such wherever they are rendered.
 *
 * INTEGRATION: the days come from A1's `applicationTimeline`, which is the single owner of
 * every projected credentialing date. This function used to recompute `submittedOn + p50/p90`
 * itself; A1's anchor is not always the submission day (an unsubmitted application anchors on
 * today), so the expirables radar and the credentialing board could put a different committee
 * date on two screens for the same application.
 */
export function milestones(state: WorldState, providerId: string): readonly Milestone[] {
  const out: Milestone[] = [];
  for (const app of openApplications(state, providerId)) {
    if (app.submittedOn === null) continue;
    const t = applicationTimeline(state, app);
    if (t.terminal) continue;
    out.push({
      applicationId: app.id,
      payerId: app.grain.payerId,
      label: 'projected committee date (median)',
      day: t.expectedByP50,
      severe: true,
    });
    out.push({
      applicationId: app.id,
      payerId: app.grain.payerId,
      label: 'projected committee date (90th percentile)',
      day: t.expectedByP90,
      severe: false,
    });
  }
  return out.slice().sort((a, b) => {
    if (a.day !== b.day) return a.day - b.day;
    return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
  });
}

/* ══════════════════════════ CAQH field satisfaction ══════════════════════════ */

function assumptionText(v: AssumptionValue | undefined): string | null {
  if (v === undefined) return null;
  switch (v.t) {
    case 'unknown': return null;
    case 'text': return v.s.length === 0 ? null : v.s;
    case 'date': return v.iso;
    case 'bool': return v.b ? 'Yes' : 'No';
    case 'int': return integer(v.n);
    case 'days': return dayCount(v.days);
    case 'cents': return money(v.cents);
    case 'bp': return integer(v.bp);
    default: return null;
  }
}

function providerInput(
  state: WorldState,
  providerId: string,
  suffix: string,
): string | null {
  return assumptionText(state.assumptions[providerInputKey(providerId, suffix)]);
}

function recordValue(p: ObservedProvider, key: string): string | null {
  switch (key) {
    case 'legalName': return p.legalName.length === 0 ? null : p.legalName;
    case 'npi': return p.npi;
    case 'licenseType': return p.licenseType;
    case 'taxonomyCode': return p.taxonomyCode;
    case 'email': return p.email;
    case 'phone': return p.phone;
    case 'dobIso': return p.dobIso;
    case 'ssnLast4': return p.ssnLast4;
    case 'mailingAddress': return p.mailingAddress;
    case 'primaryPracticeLocationId': return p.primaryPracticeLocationId;
    case 'primaryTin': return p.primaryTin;
    case 'medicareIdPtan': return p.medicareIdPtan;
    case 'medicaidId': return p.medicaidId;
    case 'gender': return p.gender;
    case 'caqhProviderId': return p.caqh.caqhProviderId;
    case 'languages': return p.languages.length === 0 ? null : p.languages.join(', ');
    default: return null;
  }
}

type FieldStatus = { readonly satisfied: boolean; readonly detail: string | null };

function fieldStatus(
  state: WorldState,
  provider: ObservedProvider,
  field: CaqhFieldDef,
  docs: readonly VaultDocument[],
  gaps: readonly GapFinding[],
  limits: MalpracticeLimits,
  locationLabels: readonly string[],
): FieldStatus {
  switch (field.source) {
    case 'provider_record': {
      const v = field.recordKey === null ? null : recordValue(provider, field.recordKey);
      return { satisfied: v !== null, detail: v };
    }
    case 'operator_input': {
      const v = field.recordKey === null ? null : providerInput(state, provider.id, field.recordKey);
      return { satisfied: v !== null, detail: v };
    }
    case 'document': {
      const kind = field.documentKind;
      const hit = docs.filter((d) => d.doc.kind === kind && d.active);
      const first = hit[0];
      return first === undefined
        ? { satisfied: false, detail: null }
        : { satisfied: true, detail: first.doc.label };
    }
    case 'derived_record': {
      switch (field.recordKey) {
        case 'licenses': {
          const n = provider.licenses.length;
          return {
            satisfied: n > 0,
            detail: n === 0 ? null : pluralize(n, 'state licence', 'state licences'),
          };
        }
        case 'locations': {
          return {
            satisfied: locationLabels.length > 0,
            detail: locationLabels.length === 0 ? null : locationLabels.join(' · '),
          };
        }
        case 'malpracticeLimits': {
          if (limits.meetsMinimum === null) {
            return { satisfied: false, detail: 'limits not readable from the certificate' };
          }
          return {
            satisfied: limits.meetsMinimum,
            detail: malpracticeLabel(limits),
          };
        }
        case 'workHistory': {
          const n = provider.workHistory.length;
          return {
            satisfied: n > 0,
            detail: n === 0 ? null : pluralize(n, 'role recorded', 'roles recorded'),
          };
        }
        case 'workHistoryGaps': {
          const open = gaps.filter((g) => g.explanation === null);
          return {
            satisfied: open.length === 0,
            detail: open.length === 0
              ? 'every gap over 30 days has a written explanation'
              : pluralize(open.length, 'gap needs an explanation', 'gaps need an explanation'),
          };
        }
        case 'authorizedPayerIds': {
          const n = provider.caqh.authorizedPayerIds.length;
          return {
            satisfied: n > 0,
            detail: n === 0 ? null : pluralize(n, 'plan authorized', 'plans authorized'),
          };
        }
        default: return { satisfied: false, detail: null };
      }
    }
    default: return { satisfied: false, detail: null };
  }
}

export function malpracticeLabel(limits: MalpracticeLimits): string {
  if (limits.perOccurrenceCents === null) return UNKNOWN;
  const per = money(limits.perOccurrenceCents);
  if (limits.aggregateCents === null) return `${per} per occurrence, aggregate ${UNKNOWN}`;
  return `${per} per occurrence / ${money(limits.aggregateCents)} aggregate`;
}

/* ══════════════════════════ formatting helpers ══════════════════════════ */

function dated(day: EpochDay | null, today: EpochDay): Dated {
  if (day === null) return { iso: '', display: UNKNOWN, relative: '', tone: 'none' };
  const fromToday = day - today;
  const tone = fromToday < 0 ? 'late' : fromToday <= 7 ? 'warn' : 'ok';
  return {
    iso: toIso(day),
    display: dateDisplay(day),
    relative: relativeDays(fromToday),
    tone,
  };
}

function expiryTone(day: EpochDay, today: EpochDay, clash: boolean): 'neutral' | 'ok' | 'warn' | 'late' {
  const fromToday = day - today;
  if (fromToday < 0) return 'late';
  if (clash) return 'late';
  if (fromToday <= 90) return 'warn';
  return 'ok';
}

function tile(
  label: string,
  value: string,
  caption: string | null,
  tone: 'neutral' | 'ok' | 'warn' | 'late' | 'info',
): StatTileModel {
  return { label, value, caption, tone, dependsOnAssumption: false, assumptionKey: null };
}

/* ══════════════════════════ the screen model ══════════════════════════ */

function locationLabelsFor(state: WorldState, providerId: string): readonly string[] {
  const ids: string[] = [];
  const p = state.observed.providers[providerId];
  if (p !== undefined && p.primaryPracticeLocationId !== null) ids.push(p.primaryPracticeLocationId);
  for (const app of providerApplications(state, providerId)) {
    if (!ids.includes(app.grain.locationId)) ids.push(app.grain.locationId);
  }
  const out: string[] = [];
  for (const id of ids.slice().sort()) {
    const loc = state.observed.locations[id];
    out.push(loc === undefined ? id : `${loc.label} — ${loc.line1}, ${loc.city}, ${loc.stateCode}`);
  }
  return out;
}

function licenseRows(provider: ObservedProvider, today: EpochDay): readonly LicenseRowModel[] {
  const rows: LicenseRowModel[] = [];
  const primaryState = provider.licenses[0]?.state ?? '';
  for (const l of provider.licenses) {
    rows.push({
      documentId: l.documentId,
      stateCode: l.state,
      licenseNumber: l.licenseNumber,
      expires: dated(tryFromIso(l.expiresIso), today),
      isPrimaryState: l.state === primaryState,
    });
  }
  return rows.slice().sort((a, b) => {
    if (a.stateCode !== b.stateCode) return a.stateCode < b.stateCode ? -1 : 1;
    return a.documentId < b.documentId ? -1 : a.documentId > b.documentId ? 1 : 0;
  });
}

function profileView(
  state: WorldState,
  provider: ObservedProvider,
  docs: readonly VaultDocument[],
  limits: MalpracticeLimits,
): ProviderProfileView {
  const today = state.meta.today;
  const prescriber = isPrescriber(provider.licenseType);
  const npi = provider.npi;
  const licenses = licenseRows(provider, today);
  const states: string[] = [];
  for (const l of licenses) if (!states.includes(l.stateCode)) states.push(l.stateCode);
  const coi = docs.filter((d) => d.doc.kind === 'malpractice_coi' && d.doc.removedOn === null);
  const npi2 = providerInput(state, provider.id, 'npi2');

  const facts: ProfileFactModel[] = [
    fact('legalName', 'Legal name', provider.legalName, null, false),
    fact('licenseType', 'Licence type', provider.licenseType, null, false),
    fact('taxonomy', 'Taxonomy', provider.taxonomyCode, taxonomyNote(provider.licenseType), false),
    fact('email', 'Email', provider.email, null, false),
    fact('phone', 'Phone', provider.phone, null, false),
    fact('mailingAddress', 'Mailing address', provider.mailingAddress, null, false),
    fact('primaryTin', 'Billing tax ID', provider.primaryTin, null, false),
    fact('medicareIdPtan', 'Medicare PTAN', provider.medicareIdPtan, null, false),
    fact('medicaidId', 'Medicaid ID', provider.medicaidId, null, false),
    fact('languages', 'Languages', provider.languages.length === 0 ? null : provider.languages.join(', '), null, false),
    fact('education', 'Professional school', providerInput(state, provider.id, 'education'), null, true),
    fact('training', 'Training', providerInput(state, provider.id, 'training'), null, true),
    fact('specialties', 'Specialties', providerInput(state, provider.id, 'specialties'), null, true),
    fact('populations', 'Populations served', providerInput(state, provider.id, 'populations'), null, true),
    fact('telehealth', 'Telehealth', providerInput(state, provider.id, 'telehealth'),
      'Modifier 95; place of service 02 away from home, 10 at home.', true),
    fact('audioOnly', 'Audio-only', providerInput(state, provider.id, 'audioOnly'),
      'Permanent for behavioural health under Medicare.', true),
  ];

  return {
    providerId: provider.id,
    legalName: provider.legalName.length === 0 ? UNKNOWN : provider.legalName,
    npiLabel: npi === null ? UNKNOWN : npi,
    npiValid: npi !== null && isValidNpi(npi),
    npiNote: 'NPI-1, the individual number. The check digit is computed over the nine-digit '
      + 'base prefixed with 80840, and the first digit of an individual NPI is 1.',
    npi2Label: npi2,
    npi2Note: npi2 === null
      ? 'No organizational NPI recorded. A solo practice billing under its own tax ID may '
        + 'legitimately have none — but a group must have one, and the claim carries it as '
        + 'the billing provider.'
      : 'NPI-2, the organizational number, billed alongside NPI-1 as the billing provider.',
    licenseTypeLabel: provider.licenseType ?? UNKNOWN,
    taxonomyLabel: provider.taxonomyCode ?? UNKNOWN,
    licenses,
    licenseStatesLabel: states.length === 0 ? UNKNOWN : states.join(', '),
    deaApplicable: prescriber,
    deaNote: prescriber
      ? 'DEA and state CDS registrations are required: this licence type prescribes.'
      : `DEA and CDS are not requested. They apply to prescribers only, and ${provider.licenseType ?? 'this licence type'} does not prescribe.`,
    malpracticeLabel: coi.length === 0 ? UNKNOWN : malpracticeLabel(limits),
    malpracticeMeetsMinimum: coi.length === 0 ? null : limits.meetsMinimum,
    malpracticeNote: `Market-standard minimum for behavioural health is `
      + `${money(MALPRACTICE_MINIMUM_CENTS.value.perOccurrence)} per occurrence and `
      + `${money(MALPRACTICE_MINIMUM_CENTS.value.aggregate)} aggregate.`,
    facts,
    practiceLocations: locationLabelsFor(state, provider.id).map((label, i) => ({
      key: `loc-${String(i)}`,
      label: i === 0 ? 'Primary location' : 'Also serving',
      value: label,
      note: null,
      userSupplied: false,
    })),
  };
}

function taxonomyNote(licenseType: LicenseType | null): string | null {
  if (licenseType === null) return null;
  return `The taxonomy code has to match the licence type on every enrolment, or the plan `
    + `rejects the file before a human reads it.`;
}

function fact(
  key: string,
  label: string,
  value: string | null,
  note: string | null,
  userSupplied: boolean,
): ProfileFactModel {
  return { key, label, value: value === null ? UNKNOWN : value, note, userSupplied };
}

function caqhSectionRows(
  state: WorldState,
  provider: ObservedProvider,
  docs: readonly VaultDocument[],
  gaps: readonly GapFinding[],
  limits: MalpracticeLimits,
  blockingPayerIds: readonly PayerId[],
): readonly CaqhSectionRowModel[] {
  const prescriber = isPrescriber(provider.licenseType);
  const locations = locationLabelsFor(state, provider.id);
  const rows: CaqhSectionRowModel[] = [];
  const sections: readonly CaqhSectionDef[] = CAQH_SECTIONS.value.slice()
    .sort((a, b) => a.order - b.order);

  for (const section of sections) {
    const fields = CAQH_FIELDS.value
      .filter((f) => f.section === section.key)
      .filter((f) => prescriber || !f.prescriberOnly);
    const fieldRows: CaqhFieldRowModel[] = [];
    const missing: string[] = [];
    const missingRequiredBy: PayerId[] = [];
    let satisfiedCount = 0;
    for (const f of fields) {
      const st = fieldStatus(state, provider, f, docs, gaps, limits, locations);
      if (st.satisfied) satisfiedCount += 1;
      else {
        missing.push(f.label);
        for (const pid of f.requiredBy) {
          if (!missingRequiredBy.includes(pid)) missingRequiredBy.push(pid);
        }
      }
      fieldRows.push({
        fieldKey: f.key,
        label: f.label,
        satisfied: st.satisfied,
        sourceLabel: sourceLabel(f),
        requiredByLabels: f.requiredBy.map((p) => payerLabel(p)),
        detail: st.detail,
      });
    }
    const marked = section.storedSection !== null
      && provider.caqh.completedSections.includes(section.storedSection);
    const complete = missing.length === 0 && (section.storedSection === null || marked);
    // Blocking means a MISSING field is one an open application's plan will not move without.
    // A section with a gap that only Medicaid cares about, when there is no Medicaid
    // application, is incomplete but is not what is holding anything up.
    const blocks = missingRequiredBy.some((pid) => blockingPayerIds.includes(pid));
    const missingLabel = missing.length === 0
      ? (complete ? null : 'Every field is filled in, but the section is not marked complete '
        + 'in CAQH.')
      : `Missing: ${missing.join(', ')}.`;
    rows.push({
      sectionKey: section.key,
      label: section.label,
      blurb: section.blurb,
      complete,
      blocking: !complete && blocks,
      whatIsMissing: missingLabel,
      markedCompleteInCaqh: marked,
      hasStoredCode: section.storedSection !== null,
      fieldsCompleteLabel: `${integer(satisfiedCount)} of `
        + `${pluralize(fields.length, 'field', 'fields')}`,
      fields: fieldRows,
    });
  }
  return rows;
}

function sourceLabel(f: CaqhFieldDef): string {
  switch (f.source) {
    case 'provider_record': return 'Provider record';
    case 'operator_input': return 'You supply this';
    case 'document': return `Document: ${documentKindLabel(f.documentKind ?? '')}`;
    case 'derived_record': return 'Read from the record';
    default: return 'Unknown';
  }
}

function caqhViewOf(
  state: WorldState,
  provider: ObservedProvider,
  sections: readonly CaqhSectionRowModel[],
  clock: AttestationClock,
): CaqhView {
  const today = state.meta.today;
  const authorized = provider.caqh.authorizedPayerIds;
  const readingRoutes = CAQH_READING_ROUTES.value;

  const needsAuth: PayerId[] = [];
  const irrelevant: PayerId[] = [];
  for (const app of openApplications(state, provider.id)) {
    const def = payer(app.grain.payerId);
    if (def === null) continue;
    const reads = readingRoutes.includes(app.route);
    if (reads && !authorized.includes(app.grain.payerId)) {
      if (!needsAuth.includes(app.grain.payerId)) needsAuth.push(app.grain.payerId);
    }
    if (!reads && !irrelevant.includes(app.grain.payerId)) irrelevant.push(app.grain.payerId);
  }

  const stalled: StalledApplicationModel[] = [];
  for (const app of openApplications(state, provider.id)) {
    const def = payer(app.grain.payerId);
    if (def === null) continue;
    if (!readingRoutes.includes(app.route)) continue;
    if (authorized.includes(app.grain.payerId)) continue;
    const submitted = app.submittedOn;
    const age = submitted === null ? null : today - submitted;
    stalled.push({
      applicationId: app.id,
      payerLabel: def.displayName,
      routeLabel: def.routeLabel,
      submittedOn: dated(submitted, today),
      ageLabel: age === null ? 'not submitted' : `${dayCount(age)} since submission`,
      medianLabel: `median ${dayCount(def.p50Days)}`,
      overdue: age !== null && age > def.p50Days,
    });
  }
  stalled.sort((a, b) => (a.applicationId < b.applicationId ? -1
    : a.applicationId > b.applicationId ? 1 : 0));

  const completeCount = sections.filter((s) => s.complete).length;
  const warning = needsAuth.length === 0 ? null
    : `${needsAuth.map((p) => payerLabel(p)).join(' and ')} read the CAQH profile and `
      + `${needsAuth.length === 1 ? 'is' : 'are'} not authorized on it. Authorization is `
      + `opt-in per plan; nothing on the application tells you it is missing, and the file `
      + `waits.`;

  const countdown = clock.daysRemaining === null
    ? 'never attested'
    : clock.daysRemaining < 0
      ? `lapsed ${dayCount(-clock.daysRemaining)} ago`
      : `${dayCount(clock.daysRemaining)} left`;

  return {
    sections,
    sectionsCompleteLabel: `${integer(completeCount)} of ${integer(sections.length)} sections complete`,
    caqhProviderIdLabel: provider.caqh.caqhProviderId ?? UNKNOWN,
    lastAttested: dated(clock.lastAttestedOn, today),
    attestationDue: dated(clock.dueOn, today),
    attestationRule: `CAQH profiles must be re-attested every `
      + `${dayCount(CAQH_ATTESTATION_DAYS.value)}. The CAQH Provider ID itself is permanent `
      + `and portable; the attestation is what expires.`,
    attestationCycleLabel: dayCount(CAQH_ATTESTATION_DAYS.value),
    attestationLapsed: clock.lapsed,
    attestationCountdownLabel: countdown,
    lapseConsequences: ATTESTATION_LAPSE_CONSEQUENCES,
    ifAttestedTodayDue: dated(clock.ifAttestedTodayDue, today),
    authorizedPayerLabels: authorized.map((p) => payerLabel(p)),
    unauthorizedPayerLabels: needsAuth.map((p) => payerLabel(p)),
    caqhIrrelevantPayerLabels: irrelevant.map((p) => payerLabel(p)),
    authorizationWarning: warning,
    stalledByAuthorization: stalled,
    tiles: [
      tile('CAQH sections', `${integer(completeCount)} of ${integer(sections.length)}`,
        'complete', completeCount === sections.length ? 'ok' : 'warn'),
      tile('Attestation due', clock.dueOn === null ? UNKNOWN : dateDisplay(clock.dueOn),
        countdown, clock.lapsed ? 'late' : (clock.daysRemaining ?? 999) <= 14 ? 'warn' : 'ok'),
      tile('Plans authorized', integer(authorized.length),
        needsAuth.length === 0 ? 'none missing' : `${integer(needsAuth.length)} missing`,
        needsAuth.length === 0 ? 'ok' : 'late'),
    ],
  };
}

function gapView(
  state: WorldState,
  provider: ObservedProvider,
  gaps: readonly GapFinding[],
  timelineStart: EpochDay | null,
): GapDetectorView {
  const today = state.meta.today;
  const segs = timelineSegments(provider);
  const templates: readonly GapTemplateModel[] = GAP_EXPLANATION_TEMPLATES.value.map((t) => ({
    payerId: t.payerId,
    payerLabel: payerLabel(t.payerId),
    template: t.template,
    maxCharsLabel: `${integer(t.maxChars)} characters`,
    requiresSignature: t.requiresSignature,
  }));

  type Entry = { readonly sortDay: number; readonly row: WorkHistoryRowModel };
  const entries: Entry[] = [];

  for (const s of segs) {
    entries.push({
      sortDay: s.fromDay,
      row: {
        rowKey: `job|${toIso(s.fromDay)}|${s.employer}`,
        employer: s.employer,
        from: dated(s.fromDay, today),
        to: s.toDay === null ? null : dated(s.toDay, today),
        isGap: false,
        gapLengthLabel: null,
        requiresExplanation: false,
        explanation: s.gapExplanation,
        gapFromIso: null,
        gapToIso: null,
        fromLabel: dateDisplay(s.fromDay),
        toLabel: s.toDay === null ? 'present' : dateDisplay(s.toDay),
        daysLabel: '',
        templates: [],
      },
    });
  }

  for (const g of gaps) {
    entries.push({
      sortDay: g.fromDay,
      row: {
        rowKey: `gap|${toIso(g.fromDay)}|${toIso(g.toDay)}`,
        employer: g.sinceSchool
          ? 'Gap since professional school'
          : g.nextEmployer === null ? 'Gap to today' : 'Gap in practice',
        from: dated(g.fromDay, today),
        to: dated(g.toDay, today),
        isGap: true,
        gapLengthLabel: dayCount(g.days),
        requiresExplanation: g.requiresExplanation,
        explanation: g.explanation,
        gapFromIso: toIso(g.fromDay),
        gapToIso: toIso(g.toDay),
        fromLabel: dateDisplay(g.fromDay),
        toLabel: dateDisplay(g.toDay),
        daysLabel: dayCount(g.days),
        templates,
      },
    });
  }

  entries.sort((a, b) => {
    if (a.sortDay !== b.sortDay) return a.sortDay - b.sortDay;
    return a.row.rowKey < b.row.rowKey ? -1 : a.row.rowKey > b.row.rowKey ? 1 : 0;
  });

  const unexplained = gaps.filter((g) => g.explanation === null).length;

  return {
    rows: entries.map((e) => e.row),
    rule: `Work history must be continuous since professional school. Any gap longer than `
      + `${dayCount(WORK_HISTORY_GAP_DAYS.value)} needs a written explanation.`,
    askRule: 'Panelist detects the gap and asks you for the reason, then formats your answer '
      + 'into each plan’s required wording. It does not infer why you were out of practice, '
      + 'and it never fills a reason in for you.',
    unexplainedCountLabel: unexplained === 0
      ? 'Every gap over 30 days has a written explanation.'
      : pluralize(unexplained, 'gap still needs an explanation', 'gaps still need an explanation'),
    timelineStart: dated(timelineStart, today),
    timelineStartNote: timelineStart === null
      ? 'No professional-school completion date on file, so the timeline starts at the first '
        + 'role you recorded. The stretch before that is not checked, and nothing is assumed '
        + 'about it.'
      : 'The timeline starts at your professional-school completion date.',
    tiles: [
      tile('Roles recorded', integer(segs.length), 'since professional school', 'neutral'),
      tile('Gaps over 30 days', integer(gaps.length), 'detected', gaps.length === 0 ? 'ok' : 'info'),
      tile('Unexplained', integer(unexplained), 'need your written answer',
        unexplained === 0 ? 'ok' : 'warn'),
    ],
  };
}

function vaultView(
  state: WorldState,
  provider: ObservedProvider,
  docs: readonly VaultDocument[],
): DocumentVaultView {
  const today = state.meta.today;
  const prescriber = isPrescriber(provider.licenseType);
  const attachedBy: Record<string, string[]> = {};
  for (const app of providerApplications(state, provider.id)) {
    for (const docId of app.attachedDocumentIds) {
      const list = attachedBy[docId] ?? [];
      list.push(app.id);
      attachedBy[docId] = list;
    }
  }

  const rows: DocumentRowModel[] = [];
  for (const d of docs) {
    const def = documentKindDef(d.doc.kind);
    const removed = d.doc.removedOn !== null;
    const replaced = d.doc.replacedByDocumentId !== null;
    const expired = d.expiresDay !== null && d.expiresDay < today;
    const status = removed ? 'Removed' : replaced ? 'Replaced' : expired ? 'Expired' : 'On file';
    const attached = attachedBy[d.doc.id] ?? [];
    rows.push({
      documentId: d.doc.id,
      kind: d.doc.kind,
      kindLabel: documentKindLabel(d.doc.kind),
      label: d.doc.label,
      issued: d.issuedDay === null ? null : dated(d.issuedDay, today),
      expires: d.expiresDay === null ? null : dated(d.expiresDay, today),
      replaced,
      removed,
      statusLabel: status,
      statusTone: removed || replaced ? 'neutral' : expired ? 'late' : 'ok',
      satisfiesLabels: (def?.satisfies ?? []).map((k) => fieldLabel(k)),
      attachedToApplicationIds: attached,
      attachedToLabel: attached.length === 0
        ? 'not attached to an application'
        : `attached to ${attached.join(', ')}`,
    });
  }

  const missing: MissingDocumentModel[] = [];
  for (const kind of requiredDocumentKinds(provider.licenseType)) {
    const have = docs.some((d) => d.doc.kind === kind && d.active);
    if (have) continue;
    const def = documentKindDef(kind);
    missing.push({
      kind,
      label: documentKindLabel(kind),
      why: def === null ? 'Required by the standard credentialing packet.'
        : def.consequenceIfLapsed,
    });
  }

  const onFile = rows.filter((r) => !r.removed && !r.replaced).length;
  const expiringSoon = docs.filter(
    (d) => d.expiresDay !== null && d.doc.removedOn === null
      && d.expiresDay >= today && d.expiresDay - today <= 90,
  ).length;

  return {
    rows,
    missingRequired: missing,
    missingRequiredLabels: missing.map((m) => m.label),
    prescriberOnlyNote: prescriber
      ? 'DEA and state CDS registrations are part of this packet because this licence type '
        + 'prescribes.'
      : `DEA and CDS are absent from this packet on purpose. They apply to prescribers only, `
        + `and asking ${provider.licenseType ?? 'a non-prescriber'} for a DEA number is the `
        + `fastest way to tell a credentialing coordinator you have never done this.`,
    tiles: [
      tile('Documents on file', integer(onFile), 'current, not replaced or removed', 'neutral'),
      tile('Required and missing', integer(missing.length),
        missing.length === 0 ? 'packet is complete' : missing.map((m) => m.label).join(', '),
        missing.length === 0 ? 'ok' : 'late'),
      tile('Expiring within 90 days', integer(expiringSoon), 'see the radar',
        expiringSoon === 0 ? 'ok' : 'warn'),
    ],
  };
}

function fieldLabel(key: string): string {
  const f = CAQH_FIELDS.value.filter((x) => x.key === key)[0];
  return f === undefined ? key : f.label;
}

function radarView(
  state: WorldState,
  provider: ObservedProvider,
  docs: readonly VaultDocument[],
  clock: AttestationClock,
): ExpirablesRadarView {
  const today = state.meta.today;
  const ms = milestones(state, provider.id).filter((m) => m.day >= today);

  type Expirable = {
    readonly rowKey: string;
    readonly documentId: string | null;
    readonly kindLabel: string;
    readonly label: string;
    readonly day: EpochDay;
    readonly consequence: string;
  };

  const items: Expirable[] = [];
  for (const d of docs) {
    if (d.expiresDay === null) continue;
    if (d.doc.removedOn !== null || d.doc.replacedByDocumentId !== null) continue;
    const def = documentKindDef(d.doc.kind);
    items.push({
      rowKey: `doc|${d.doc.id}`,
      documentId: d.doc.id,
      kindLabel: documentKindLabel(d.doc.kind),
      label: d.doc.label,
      day: d.expiresDay,
      consequence: def?.consequenceIfLapsed
        ?? 'A lapse here stops the file until it is replaced.',
    });
  }
  if (clock.dueOn !== null) {
    items.push({
      rowKey: 'caqh|attestation',
      documentId: null,
      kindLabel: 'CAQH attestation',
      label: `Attestation, ${dayCount(CAQH_ATTESTATION_DAYS.value)} cycle`,
      day: clock.dueOn,
      consequence: ATTESTATION_LAPSE_CONSEQUENCES[0]
        ?? 'A lapsed profile blocks new applications.',
    });
  }

  items.sort((a, b) => {
    if (a.day !== b.day) return a.day - b.day;
    if (a.kindLabel !== b.kindLabel) return a.kindLabel < b.kindLabel ? -1 : 1;
    return a.rowKey < b.rowKey ? -1 : a.rowKey > b.rowKey ? 1 : 0;
  });

  const rows: ExpirableRowModel[] = [];
  for (const it of items) {
    const clashes: MilestoneClashModel[] = [];
    for (const m of ms) {
      if (it.day >= m.day) continue;
      const before = m.day - it.day;
      clashes.push({
        applicationId: m.applicationId,
        payerLabel: payerLabel(m.payerId),
        milestoneLabel: m.label,
        milestone: dated(m.day, today),
        relationLabel: `expires ${dayCount(before)} before ${payerLabel(m.payerId)}'s `
          + `${m.label}, ${dateDisplay(m.day)}`,
        severe: m.severe,
      });
    }
    // Severe first, then soonest: the median committee date is the one that actually decides
    // whether this file is looked at with a valid certificate in it.
    clashes.sort((a, b) => {
      if (a.severe !== b.severe) return a.severe ? -1 : 1;
      if (a.milestone.iso !== b.milestone.iso) return a.milestone.iso < b.milestone.iso ? -1 : 1;
      return a.applicationId < b.applicationId ? -1 : a.applicationId > b.applicationId ? 1 : 0;
    });
    const fromToday = it.day - today;
    const severeClash = clashes.some((c) => c.severe);
    const headline = fromToday < 0
      ? `Expired ${dayCount(-fromToday)} ago.`
      : clashes.length === 0
        ? `Expires ${relativeDays(fromToday)}, clear of every projected committee date.`
        : `Expires ${relativeDays(fromToday)} — ${clashes[0]?.relationLabel ?? ''}.`;
    rows.push({
      rowKey: it.rowKey,
      documentId: it.documentId,
      kindLabel: it.kindLabel,
      label: it.label,
      expires: dated(it.day, today),
      daysLabel: relativeDays(fromToday),
      tone: expiryTone(it.day, today, severeClash),
      consequenceIfLapsed: it.consequence,
      clashes,
      headlineLabel: headline,
    });
  }

  const clashing = rows.filter((r) => r.clashes.length > 0).length;
  const lapsed = rows.filter((r) => r.expires.tone === 'late').length;

  return {
    rows,
    milestoneNote: ms.length === 0
      ? 'No open application has a projected committee date yet, so these expiry dates are '
        + 'shown on their own.'
      : `Projected committee dates come from each plan's processing window applied to the day `
        + `you submitted. They are projections, not dates a plan gave you.`,
    noClashLabel: 'clear of every projected committee date',
    tiles: [
      tile('Expirables tracked', integer(rows.length), 'documents plus the attestation clock',
        'neutral'),
      tile('Lapse before a committee date', integer(clashing),
        clashing === 0 ? 'nothing expires mid-decision' : 'the quiet way a file dies',
        clashing === 0 ? 'ok' : 'late'),
      tile('Already lapsed', integer(lapsed), 'as of today', lapsed === 0 ? 'ok' : 'late'),
    ],
  };
}

/**
 * The whole provider screen for one clinician, fully formatted. `view/` cannot compute any of
 * this, so it is all produced here and passed through.
 */
export function providerScreenModel(
  state: WorldState,
  providerId: ProviderId | string,
): ProviderScreenModel | null {
  const provider: ObservedProvider | undefined = state.observed.providers[providerId];
  if (provider === undefined) return null;
  const today = state.meta.today;

  const docs = vaultDocuments(state, provider.id);
  const coi = docs.filter((d) => d.doc.kind === 'malpractice_coi' && d.doc.removedOn === null);
  const limits = coi.length === 0 ? UNKNOWN_LIMITS
    : parseMalpracticeLabel(coi[coi.length - 1]?.doc.label ?? '');

  const startIso = providerInput(state, provider.id, 'professionalSchoolEndIso');
  const timelineStart = startIso === null ? null : tryFromIso(startIso);
  const gaps = workHistoryGaps(provider, timelineStart, today);
  const clock = attestationClock(provider.caqh, today);

  const blockingPayerIds: PayerId[] = [];
  for (const app of openApplications(state, provider.id)) {
    if (!blockingPayerIds.includes(app.grain.payerId)) blockingPayerIds.push(app.grain.payerId);
  }

  const sections = caqhSectionRows(state, provider, docs, gaps, limits, blockingPayerIds);
  const caqh = caqhViewOf(state, provider, sections, clock);
  const gapsView = gapView(state, provider, gaps, timelineStart);
  const vault = vaultView(state, provider, docs);
  const radar = radarView(state, provider, docs, clock);

  const completeSections = sections.filter((s) => s.complete).length;
  const unexplained = gaps.filter((g) => g.explanation === null).length;
  const clashing = radar.rows.filter((r) => r.clashes.length > 0).length;

  return {
    providerId: provider.id,
    displayName: provider.legalName.length === 0 ? provider.id : provider.legalName,
    licenseTypeLabel: provider.licenseType ?? UNKNOWN,
    // A neutral chip: the clock is context, not a deadline.
    today: { ...dated(today, today), tone: 'none' },
    profile: profileView(state, provider, docs, limits),
    caqh,
    gaps: gapsView,
    vault,
    radar,
    tiles: [
      tile('CAQH sections complete',
        `${integer(completeSections)} of ${integer(sections.length)}`,
        caqh.sectionsCompleteLabel,
        completeSections === sections.length ? 'ok' : 'warn'),
      tile('Attestation due',
        clock.dueOn === null ? UNKNOWN : dateDisplay(clock.dueOn),
        caqh.attestationCountdownLabel,
        clock.lapsed ? 'late' : (clock.daysRemaining ?? 999) <= 14 ? 'warn' : 'ok'),
      tile('Unexplained work-history gaps', integer(unexplained),
        unexplained === 0 ? 'none outstanding' : 'each one needs your written answer',
        unexplained === 0 ? 'ok' : 'warn'),
      tile('Expiries before a committee date', integer(clashing),
        clashing === 0 ? 'nothing expires mid-decision' : 'a certificate lapsing mid-committee '
          + 'is the quiet way a file dies',
        clashing === 0 ? 'ok' : 'late'),
    ],
  };
}

/** Every provider in the world, in id order, as a screen model. */
export function providerScreenModels(state: WorldState): readonly ProviderScreenModel[] {
  const ids = Object.keys(state.observed.providers).slice().sort();
  const out: ProviderScreenModel[] = [];
  for (const id of ids) {
    const m = providerScreenModel(state, id);
    if (m !== null) out.push(m);
  }
  return out;
}
