/**
 * Handler slice — A5 — provider / CAQH / documents.
 *
 * The keys, the module name and the exported symbol are FROZEN: `engine/step.ts` builds its
 * dispatch table from them and a missing key is a compile error there.
 *
 * Every handler returns `{ok:true,state}` or `reject(code, detail)` and NEVER throws.
 *
 * Two domain rules are enforced here rather than only rendered:
 *  - a DEA or CDS document cannot be filed against a non-prescribing licence type;
 *  - Medicare is not a CAQH plan, so authorizing it inside CAQH is a no-op the operator
 *    should be told about rather than a checkbox that quietly does nothing.
 */
import { isoDate } from '../../core/brand';
import type {
  CaqhSection, DocumentKind, LicenseType, ProviderField,
} from '../../core/events';
import { LICENSE_TYPES } from '../../core/events';
import type { PayerId, ProviderId } from '../../core/ids';
import { PAYER_IDS } from '../../core/ids';
import type {
  CaqhProfile, LicenseRecord, ObservedDocument, ObservedProvider, StepResult, WorkHistorySegment,
  WorldState,
} from '../../core/world';
import { isPrescriber } from '../../data/rulebook/caqh';
import { addDays, toIso, tryFromIso } from '../dates';
import { isValidNpi } from '../provider';
import type { HandlerSlice } from './kit';
import { accept, reject } from './kit';

/* ────────────────────────────── shared helpers ────────────────────────────── */

const EMPTY_CAQH: CaqhProfile = {
  caqhProviderId: null,
  lastAttestedOn: null,
  completedSections: [],
  authorizedPayerIds: [],
};

/**
 * There is no `CreateProvider` event: a provider comes into being the first time a field is
 * set on it, and the id arrives explicitly in the payload per CONTRACT §0. So every provider
 * handler upserts.
 */
function blankProvider(id: ProviderId): ObservedProvider {
  return {
    id,
    legalName: '',
    npi: null,
    licenseType: null,
    taxonomyCode: null,
    email: null,
    phone: null,
    dobIso: null,
    ssnLast4: null,
    mailingAddress: null,
    primaryPracticeLocationId: null,
    primaryTin: null,
    medicareIdPtan: null,
    medicaidId: null,
    gender: null,
    languages: [],
    licenses: [],
    workHistory: [],
    caqh: EMPTY_CAQH,
  };
}

function providerOr(state: WorldState, id: ProviderId): ObservedProvider {
  return state.observed.providers[id] ?? blankProvider(id);
}

function withProvider(state: WorldState, p: ObservedProvider): WorldState {
  return {
    ...state,
    observed: {
      ...state.observed,
      providers: { ...state.observed.providers, [p.id]: p },
    },
  };
}

function withDocument(state: WorldState, d: ObservedDocument): WorldState {
  return {
    ...state,
    observed: {
      ...state.observed,
      documents: { ...state.observed.documents, [d.id]: d },
    },
  };
}

const SECTION_ORDER: readonly CaqhSection[] = [
  'personal', 'education', 'training', 'specialties', 'practice_locations',
  'hospital_affiliations', 'malpractice_insurance', 'work_history', 'disclosure',
  'authorization', 'attestation',
];

function sortSections(xs: readonly CaqhSection[]): readonly CaqhSection[] {
  return xs.slice().sort((a, b) => SECTION_ORDER.indexOf(a) - SECTION_ORDER.indexOf(b));
}

function sortPayers(xs: readonly PayerId[]): readonly PayerId[] {
  return xs.slice().sort((a, b) => PAYER_IDS.indexOf(a) - PAYER_IDS.indexOf(b));
}

function segmentOrder(a: WorkHistorySegment, b: WorkHistorySegment): number {
  if (a.fromIso !== b.fromIso) return a.fromIso < b.fromIso ? -1 : 1;
  const at = a.toIso ?? '9999-12-31';
  const bt = b.toIso ?? '9999-12-31';
  if (at !== bt) return at < bt ? -1 : 1;
  return a.employer < b.employer ? -1 : a.employer > b.employer ? 1 : 0;
}

/* ────────────────────────────── handlers ────────────────────────────── */

const setProviderField = (
  state: WorldState,
  ev: { readonly providerId: ProviderId; readonly field: ProviderField; readonly value: string | null },
): StepResult => {
  const p = providerOr(state, ev.providerId);
  const v = ev.value;
  const empty = v === null || v.trim().length === 0;
  const value = empty ? null : v.trim();

  switch (ev.field) {
    case 'legalName':
      return accept(withProvider(state, { ...p, legalName: value ?? '' }));
    case 'npi': {
      if (value !== null && !isValidNpi(value)) {
        return reject('BAD_PAYLOAD',
          `${value} is not a valid NPI: ten digits, first digit 1 or 2, check digit computed `
          + 'over the nine-digit base prefixed with 80840');
      }
      return accept(withProvider(state, { ...p, npi: value }));
    }
    case 'ssnLast4': {
      if (value !== null && !/^\d{4}$/.test(value)) {
        return reject('BAD_PAYLOAD', 'SSN last four must be exactly four digits');
      }
      return accept(withProvider(state, { ...p, ssnLast4: value }));
    }
    case 'dob': {
      if (value !== null && tryFromIso(value) === null) {
        return reject('BAD_PAYLOAD', `${value} is not a YYYY-MM-DD calendar date`);
      }
      return accept(withProvider(state, { ...p, dobIso: value === null ? null : isoDate(value) }));
    }
    case 'email':
      return accept(withProvider(state, { ...p, email: value }));
    case 'phone':
      return accept(withProvider(state, { ...p, phone: value }));
    case 'mailingAddress':
      return accept(withProvider(state, { ...p, mailingAddress: value }));
    case 'primaryPracticeLocationId': {
      if (value !== null && !value.startsWith('loc_')) {
        return reject('BAD_PAYLOAD', `${value} is not a location id`);
      }
      return accept(withProvider(state, {
        ...p, primaryPracticeLocationId: value === null ? null : `loc_${value.slice(4)}`,
      }));
    }
    case 'primaryTin': {
      if (value !== null && !value.startsWith('tin_')) {
        return reject('BAD_PAYLOAD', `${value} is not a tax id`);
      }
      return accept(withProvider(state, {
        ...p, primaryTin: value === null ? null : `tin_${value.slice(4)}`,
      }));
    }
    case 'medicareIdPtan':
      return accept(withProvider(state, { ...p, medicareIdPtan: value }));
    case 'medicaidId':
      return accept(withProvider(state, { ...p, medicaidId: value }));
    case 'caqhProviderId':
      return accept(withProvider(state, {
        ...p, caqh: { ...p.caqh, caqhProviderId: value },
      }));
    case 'gender':
      return accept(withProvider(state, { ...p, gender: value }));
    case 'languages': {
      const langs = value === null ? []
        : value.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
      return accept(withProvider(state, { ...p, languages: langs.slice().sort() }));
    }
    default:
      return reject('BAD_PAYLOAD', `unknown provider field`);
  }
};

export const providerHandlers = {
  SetProviderField: (state, ev) => setProviderField(state, ev),

  SetProviderLicenseType: (state, ev) => {
    if (!LICENSE_TYPES.includes(ev.licenseType)) {
      return reject('BAD_PAYLOAD', `${String(ev.licenseType)} is not a licence type`);
    }
    const p = providerOr(state, ev.providerId);
    return accept(withProvider(state, { ...p, licenseType: ev.licenseType }));
  },

  SetProviderTaxonomy: (state, ev) => {
    const code = ev.taxonomyCode.trim();
    if (!/^[0-9A-Za-z]{10}$/.test(code)) {
      return reject('BAD_PAYLOAD',
        `${code} is not a ten-character taxonomy code`);
    }
    const p = providerOr(state, ev.providerId);
    return accept(withProvider(state, { ...p, taxonomyCode: code }));
  },

  AddLicense: (state, ev) => {
    if (state.observed.documents[ev.documentId] !== undefined) {
      return reject('DUPLICATE_ID', `document ${ev.documentId} already exists`);
    }
    if (!/^[A-Z]{2}$/.test(ev.state)) {
      return reject('BAD_PAYLOAD', `${ev.state} is not a two-letter state code`);
    }
    if (tryFromIso(ev.expiresIso) === null) {
      return reject('BAD_PAYLOAD', `${ev.expiresIso} is not a calendar date`);
    }
    if (ev.licenseNumber.trim().length === 0) {
      return reject('BAD_PAYLOAD', 'licence number is empty');
    }
    const p = providerOr(state, ev.documentId.startsWith('doc_') ? ev.providerId : ev.providerId);
    if (p.licenses.some((l) => l.state === ev.state && l.licenseNumber === ev.licenseNumber)) {
      return reject('DUPLICATE_ID',
        `${ev.state} licence ${ev.licenseNumber} is already on file`);
    }
    const record: LicenseRecord = {
      documentId: ev.documentId,
      state: ev.state,
      licenseNumber: ev.licenseNumber.trim(),
      expiresIso: ev.expiresIso,
    };
    const licenses = [...p.licenses, record].slice().sort((a, b) => {
      if (a.state !== b.state) return a.state < b.state ? -1 : 1;
      return a.licenseNumber < b.licenseNumber ? -1 : 1;
    });
    const doc: ObservedDocument = {
      id: ev.documentId,
      subject: { s: 'provider', providerId: ev.providerId },
      kind: 'license',
      label: `${ev.state} licence ${record.licenseNumber}`,
      addedOn: state.meta.today,
      issuedIso: null,
      expiresIso: ev.expiresIso,
      replacedByDocumentId: null,
      removedOn: null,
      removalReason: null,
    };
    return accept(withDocument(withProvider(state, { ...p, licenses }), doc));
  },

  AddDocument: (state, ev) => {
    if (state.observed.documents[ev.documentId] !== undefined) {
      return reject('DUPLICATE_ID', `document ${ev.documentId} already exists`);
    }
    if (ev.label.trim().length === 0) {
      return reject('BAD_PAYLOAD', 'document label is empty');
    }
    if (ev.issuedIso !== null && tryFromIso(ev.issuedIso) === null) {
      return reject('BAD_PAYLOAD', `${ev.issuedIso} is not a calendar date`);
    }
    if (ev.expiresIso !== null && tryFromIso(ev.expiresIso) === null) {
      return reject('BAD_PAYLOAD', `${ev.expiresIso} is not a calendar date`);
    }
    const prescriberOnly: readonly DocumentKind[] = ['dea_registration', 'cds_registration'];
    if (prescriberOnly.includes(ev.kind) && ev.subject.s === 'provider') {
      const p = state.observed.providers[ev.subject.providerId];
      const lt: LicenseType | null = p?.licenseType ?? null;
      if (lt !== null && !isPrescriber(lt)) {
        return reject('ILLEGAL_TRANSITION',
          `${ev.kind === 'dea_registration' ? 'DEA' : 'CDS'} registrations apply to `
          + `prescribers only; ${lt} does not prescribe`);
      }
    }
    const doc: ObservedDocument = {
      id: ev.documentId,
      subject: ev.subject,
      kind: ev.kind,
      label: ev.label.trim(),
      addedOn: state.meta.today,
      issuedIso: ev.issuedIso,
      expiresIso: ev.expiresIso,
      replacedByDocumentId: null,
      removedOn: null,
      removalReason: null,
    };
    return accept(withDocument(state, doc));
  },

  ReplaceDocument: (state, ev) => {
    const old = state.observed.documents[ev.documentId];
    if (old === undefined) return reject('UNKNOWN_ENTITY', `no document ${ev.documentId}`);
    if (old.removedOn !== null) {
      return reject('ILLEGAL_TRANSITION', `document ${ev.documentId} was removed`);
    }
    if (old.replacedByDocumentId !== null) {
      return reject('ILLEGAL_TRANSITION',
        `document ${ev.documentId} was already replaced by ${old.replacedByDocumentId}`);
    }
    if (state.observed.documents[ev.newDocumentId] !== undefined) {
      return reject('DUPLICATE_ID', `document ${ev.newDocumentId} already exists`);
    }
    if (ev.issuedIso !== null && tryFromIso(ev.issuedIso) === null) {
      return reject('BAD_PAYLOAD', `${ev.issuedIso} is not a calendar date`);
    }
    if (ev.expiresIso !== null && tryFromIso(ev.expiresIso) === null) {
      return reject('BAD_PAYLOAD', `${ev.expiresIso} is not a calendar date`);
    }
    const replacement: ObservedDocument = {
      id: ev.newDocumentId,
      subject: old.subject,
      kind: old.kind,
      label: ev.label.trim().length === 0 ? old.label : ev.label.trim(),
      addedOn: state.meta.today,
      issuedIso: ev.issuedIso,
      expiresIso: ev.expiresIso,
      replacedByDocumentId: null,
      removedOn: null,
      removalReason: null,
    };
    let next = withDocument(state, { ...old, replacedByDocumentId: ev.newDocumentId });
    next = withDocument(next, replacement);
    if (old.kind === 'license' && old.subject.s === 'provider') {
      const p = next.observed.providers[old.subject.providerId];
      if (p !== undefined) {
        const licenses = p.licenses.map((l) => (
          l.documentId === old.id
            ? {
              ...l,
              documentId: ev.newDocumentId,
              expiresIso: ev.expiresIso ?? l.expiresIso,
            }
            : l
        ));
        next = withProvider(next, { ...p, licenses });
      }
    }
    return accept(next);
  },

  RemoveDocument: (state, ev) => {
    const doc = state.observed.documents[ev.documentId];
    if (doc === undefined) return reject('UNKNOWN_ENTITY', `no document ${ev.documentId}`);
    if (doc.removedOn !== null) {
      return reject('ILLEGAL_TRANSITION', `document ${ev.documentId} is already removed`);
    }
    if (ev.reason.trim().length === 0) {
      return reject('BAD_PAYLOAD', 'a removal reason is required');
    }
    let next = withDocument(state, {
      ...doc, removedOn: state.meta.today, removalReason: ev.reason.trim(),
    });
    if (doc.kind === 'license' && doc.subject.s === 'provider') {
      const p = next.observed.providers[doc.subject.providerId];
      if (p !== undefined) {
        next = withProvider(next, {
          ...p, licenses: p.licenses.filter((l) => l.documentId !== doc.id),
        });
      }
    }
    return accept(next);
  },

  AddWorkHistorySegment: (state, ev) => {
    const from = tryFromIso(ev.fromIso);
    if (from === null) return reject('BAD_PAYLOAD', `${ev.fromIso} is not a calendar date`);
    if (ev.toIso !== null) {
      const to = tryFromIso(ev.toIso);
      if (to === null) return reject('BAD_PAYLOAD', `${ev.toIso} is not a calendar date`);
      if (to < from) return reject('BAD_PAYLOAD', 'work history segment ends before it starts');
    }
    if (ev.employer.trim().length === 0) {
      return reject('BAD_PAYLOAD', 'employer is empty');
    }
    const p = providerOr(state, ev.providerId);
    const dup = p.workHistory.some(
      (s) => s.employer === ev.employer.trim() && s.fromIso === ev.fromIso && s.toIso === ev.toIso,
    );
    if (dup) return reject('DUPLICATE_ID', 'that work history segment is already recorded');
    const seg: WorkHistorySegment = {
      employer: ev.employer.trim(),
      fromIso: ev.fromIso,
      toIso: ev.toIso,
      gapExplanation: null,
    };
    const workHistory = [...p.workHistory, seg].slice().sort(segmentOrder);
    return accept(withProvider(state, { ...p, workHistory }));
  },

  RemoveWorkHistorySegment: (state, ev) => {
    const p = state.observed.providers[ev.providerId];
    if (p === undefined) return reject('UNKNOWN_ENTITY', `no provider ${ev.providerId}`);
    const keep = p.workHistory.filter(
      (s) => !(s.fromIso === ev.fromIso && s.toIso === ev.toIso),
    );
    if (keep.length === p.workHistory.length) {
      return reject('UNKNOWN_ENTITY', 'no work history segment with those dates');
    }
    return accept(withProvider(state, { ...p, workHistory: keep }));
  },

  /**
   * The user tells us the reason; we store it verbatim and format it per plan elsewhere.
   * Nothing in this handler infers, defaults or rewrites the explanation.
   */
  ExplainWorkHistoryGap: (state, ev) => {
    const p = state.observed.providers[ev.providerId];
    if (p === undefined) return reject('UNKNOWN_ENTITY', `no provider ${ev.providerId}`);
    if (ev.explanation.trim().length === 0) {
      return reject('BAD_PAYLOAD', 'an explanation is required, and only you can write it');
    }
    const gapTo = tryFromIso(ev.gapToIso);
    if (gapTo === null || tryFromIso(ev.gapFromIso) === null) {
      return reject('BAD_PAYLOAD', 'gap bounds must be YYYY-MM-DD calendar dates');
    }
    // The gap is the OPEN interval between two roles: it ends the day before the next role
    // starts. `gapToIso + 1 day` is therefore the following segment's start date.
    const nextStart = toIso(addDays(gapTo, 1));
    const idx = p.workHistory.findIndex((s) => s.fromIso === nextStart);
    if (idx < 0) {
      return reject('UNKNOWN_ENTITY',
        `no work history segment starts on ${nextStart}, so there is no gap ending `
        + `${ev.gapToIso} to explain`);
    }
    const workHistory = p.workHistory.map((s, i) => (
      i === idx ? { ...s, gapExplanation: ev.explanation.trim() } : s
    ));
    return accept(withProvider(state, { ...p, workHistory }));
  },

  AttestCaqh: (state, ev) => {
    const p = state.observed.providers[ev.providerId];
    if (p === undefined) return reject('UNKNOWN_ENTITY', `no provider ${ev.providerId}`);
    return accept(withProvider(state, {
      ...p, caqh: { ...p.caqh, lastAttestedOn: state.meta.today },
    }));
  },

  AuthorizePayerInCaqh: (state, ev) => {
    const p = state.observed.providers[ev.providerId];
    if (p === undefined) return reject('UNKNOWN_ENTITY', `no provider ${ev.providerId}`);
    if (!PAYER_IDS.includes(ev.payerId)) {
      return reject('BAD_PAYLOAD', `${String(ev.payerId)} is not a payer`);
    }
    if (ev.payerId === 'mcr') {
      return reject('ILLEGAL_TRANSITION',
        'Medicare enrolls through PECOS and does not read the CAQH profile, so there is '
        + 'nothing to authorize');
    }
    if (p.caqh.authorizedPayerIds.includes(ev.payerId)) return accept(state);
    return accept(withProvider(state, {
      ...p,
      caqh: {
        ...p.caqh,
        authorizedPayerIds: sortPayers([...p.caqh.authorizedPayerIds, ev.payerId]),
      },
    }));
  },

  RevokePayerAuthorizationInCaqh: (state, ev) => {
    const p = state.observed.providers[ev.providerId];
    if (p === undefined) return reject('UNKNOWN_ENTITY', `no provider ${ev.providerId}`);
    if (!p.caqh.authorizedPayerIds.includes(ev.payerId)) {
      return reject('UNKNOWN_ENTITY', `${ev.payerId} is not authorized on this profile`);
    }
    return accept(withProvider(state, {
      ...p,
      caqh: {
        ...p.caqh,
        authorizedPayerIds: p.caqh.authorizedPayerIds.filter((x) => x !== ev.payerId),
      },
    }));
  },

  CompleteCaqhSection: (state, ev) => {
    const p = state.observed.providers[ev.providerId];
    if (p === undefined) return reject('UNKNOWN_ENTITY', `no provider ${ev.providerId}`);
    if (!SECTION_ORDER.includes(ev.section)) {
      return reject('BAD_PAYLOAD', `${String(ev.section)} is not a CAQH section`);
    }
    if (p.caqh.completedSections.includes(ev.section)) return accept(state);
    return accept(withProvider(state, {
      ...p,
      caqh: {
        ...p.caqh,
        completedSections: sortSections([...p.caqh.completedSections, ev.section]),
      },
    }));
  },
} satisfies HandlerSlice<
  | 'SetProviderField'
  | 'SetProviderLicenseType'
  | 'SetProviderTaxonomy'
  | 'AddLicense'
  | 'AddDocument'
  | 'ReplaceDocument'
  | 'RemoveDocument'
  | 'AddWorkHistorySegment'
  | 'RemoveWorkHistorySegment'
  | 'ExplainWorkHistoryGap'
  | 'AttestCaqh'
  | 'AuthorizePayerInCaqh'
  | 'RevokePayerAuthorizationInCaqh'
  | 'CompleteCaqhSection'
>;
