/**
 * Handler slice — the mechanical world and the cold start.
 *
 * INTEGRATION. These four were the last `NOT_IMPLEMENTED` bodies in the dispatch table. Every
 * event in `/demo/cold-start` therefore became a recorded no-op and the scenario rendered as a
 * blank product — a failure a type checker cannot see and nine green domain suites did not
 * touch, because `step` is total by contract and a rejection is a legal outcome.
 *
 * Every handler MUST NOT THROW. Illegal input returns `reject(code, detail)`.
 */
import type { EpochDay } from '../../core/brand';
import type { ContradictionId, ImportMappingId, ProviderId } from '../../core/ids';
import type {
  Contradiction, Evidence, ImportMappingRow, ObservedGroup, ObservedLocation, ObservedProvider,
  WorldState,
} from '../../core/world';
import {
  evidenceBundleFixture, rosterImportFixture,
  type ImportedProviderRow, type RosterImportFixture,
} from '../../fixtures/coldstart';
import { importedContradiction, importedEvidence, importedEvidenceId } from '../simworld';
import type { Handler, HandlerSlice } from './kit';
import { accept, reject } from './kit';

/* ────────────────────────────── entity construction ────────────────────────────── */

/**
 * A provider imported from a roster file. Everything the file does not carry stays `null`:
 * a roster export has a name, an NPI and a licence type and nothing else, and inventing a date
 * of birth or a mailing address here would put an unobserved value into `observed`.
 */
function providerFromRow(row: ImportedProviderRow, tin: RosterImportFixture['tin'],
  locationId: RosterImportFixture['office']['id']): ObservedProvider {
  return {
    id: row.providerId,
    legalName: row.legalName,
    npi: row.npi,
    licenseType: row.licenseType,
    taxonomyCode: row.taxonomyCode,
    email: null,
    phone: null,
    dobIso: null,
    ssnLast4: null,
    mailingAddress: null,
    primaryPracticeLocationId: locationId,
    primaryTin: tin,
    medicareIdPtan: null,
    medicaidId: null,
    gender: null,
    languages: [],
    licenses: [],
    workHistory: [],
    caqh: {
      caqhProviderId: null,
      lastAttestedOn: null,
      completedSections: [],
      authorizedPayerIds: [],
    },
  };
}

function locationFrom(f: RosterImportFixture): ObservedLocation {
  return {
    id: f.office.id,
    label: f.office.label,
    line1: f.office.line1,
    city: f.office.city,
    stateCode: f.office.stateCode,
    postalCode: f.office.postalCode,
    placeOfService: f.office.placeOfService,
  };
}

function groupFrom(f: RosterImportFixture, memberIds: readonly ProviderId[]): ObservedGroup {
  return {
    id: f.groupId,
    name: f.groupName,
    tin: f.tin,
    memberProviderIds: memberIds,
    locationIds: [f.office.id],
    // Whether the plan delegates credentialing to this group is NOT on the roster file. An
    // absent key means "nobody told us", which is different from "no".
    delegatedByPayer: {},
  };
}

function mappingRow(
  f: RosterImportFixture, index: number,
): ImportMappingRow | null {
  const m = f.mappings[index];
  if (m === undefined) return null;
  return {
    id: m.id,
    label: m.label,
    candidates: m.candidates,
    chosen: null,
    rejectedReason: null,
    decidedOn: null,
  };
}

/* ────────────────────────────── ImportRoster ────────────────────────────── */

const handleImportRoster: Handler<'ImportRoster'> = (state, ev) => {
  const f = rosterImportFixture(ev.fixtureId);
  if (f === null) {
    return reject('BAD_PAYLOAD', `no roster import named ${ev.fixtureId}`);
  }
  if (state.workspace.importedFixtureIds.includes(ev.fixtureId)) {
    return reject('DUPLICATE_ID', `${ev.fixtureId} has already been imported`);
  }
  // The event carries the ids explicitly (CONTRACT 0). A row in the file that this world did
  // not ask for is not imported: the operator chose which rows to take.
  const wanted: readonly ProviderId[] = ev.providerIds;
  const rows = f.providers.filter((r) => wanted.includes(r.providerId));
  if (rows.length === 0) {
    return reject('BAD_PAYLOAD', 'none of those provider ids appear in that roster file');
  }
  for (const r of rows) {
    if (state.observed.providers[r.providerId] !== undefined) {
      return reject('DUPLICATE_ID', `provider ${r.providerId} already exists in this world`);
    }
  }

  const providers: Record<string, ObservedProvider> = { ...state.observed.providers };
  const memberIds: ProviderId[] = [];
  for (const r of rows) {
    providers[r.providerId] = providerFromRow(r, f.tin, f.office.id);
    memberIds.push(r.providerId);
  }
  memberIds.sort();

  const mappings: Record<string, ImportMappingRow> = { ...state.workspace.importMappings };
  for (let i = 0; i < f.mappings.length; i += 1) {
    const row = mappingRow(f, i);
    if (row === null) continue;
    if (mappings[row.id] !== undefined) continue;
    mappings[row.id] = row;
  }

  return accept({
    ...state,
    observed: {
      ...state.observed,
      providers,
      locations: { ...state.observed.locations, [f.office.id]: locationFrom(f) },
      groups: { ...state.observed.groups, [f.groupId]: groupFrom(f, memberIds) },
    },
    workspace: {
      ...state.workspace,
      importMappings: mappings,
      importedFixtureIds: [...state.workspace.importedFixtureIds, ev.fixtureId].slice().sort(),
    },
  });
};

/* ────────────────────────────── ImportEvidenceBundle ────────────────────────────── */

const handleImportEvidenceBundle: Handler<'ImportEvidenceBundle'> = (state, ev) => {
    const b = evidenceBundleFixture(ev.fixtureId);
    if (b === null) {
      return reject('BAD_PAYLOAD', `no evidence bundle named ${ev.fixtureId}`);
    }
    if (state.workspace.importedFixtureIds.includes(ev.fixtureId)) {
      return reject('DUPLICATE_ID', `${ev.fixtureId} has already been imported`);
    }
    const observedOn: EpochDay = state.meta.today;

    // Contradictions are attached to the evidence they hold together, so the artifact carries
    // the contradiction id and the contradiction carries the artifact ids. Neither is resolved.
    const contradictionIdsFor = new Map<number, ContradictionId[]>();
    const contradictions: Contradiction[] = [];
    for (const c of b.contradictions) {
      const ids = c.artifactOrdinals.map((o) => importedEvidenceId(o));
      const made = importedContradiction({
        ordinal: c.ordinal,
        subject: c.subject,
        question: c.question,
        evidenceIds: ids,
        detectedOn: observedOn,
      });
      contradictions.push(made);
      for (const o of c.artifactOrdinals) {
        const list = contradictionIdsFor.get(o) ?? [];
        list.push(made.id);
        contradictionIdsFor.set(o, list);
      }
    }

    const added: Evidence[] = [];
    for (const a of b.artifacts) {
      const base = importedEvidence(a, observedOn);
      const ctrs = contradictionIdsFor.get(a.ordinal);
      added.push(ctrs === undefined ? base : { ...base, contradictionIds: ctrs.slice().sort() });
    }

    const nextContradictions: Record<string, Contradiction> = {
      ...state.observed.contradictions,
    };
    for (const c of contradictions) nextContradictions[c.id] = c;

    return accept({
      ...state,
      observed: {
        ...state.observed,
        evidence: [...state.observed.evidence, ...added],
        contradictions: nextContradictions,
      },
      workspace: {
        ...state.workspace,
        importedFixtureIds: [...state.workspace.importedFixtureIds, ev.fixtureId].slice().sort(),
      },
    });
  };

/* ────────────────────────────── deciding a row ────────────────────────────── */

function decided(
  state: WorldState,
  mappingId: ImportMappingId,
  next: ImportMappingRow,
): WorldState {
  return {
    ...state,
    workspace: {
      ...state.workspace,
      importMappings: { ...state.workspace.importMappings, [mappingId]: next },
    },
  };
}

const handleResolveImportMapping: Handler<'ResolveImportMapping'> = (state, ev) => {
    const row = state.workspace.importMappings[ev.mappingId];
    if (row === undefined) return reject('UNKNOWN_ENTITY', `no import row ${ev.mappingId}`);
    if (row.decidedOn !== null) {
      return reject('ILLEGAL_TRANSITION', `import row ${ev.mappingId} was already decided`);
    }
    if (!row.candidates.includes(ev.chosen)) {
      return reject('BAD_PAYLOAD', `${ev.chosen} is not one of the candidates on that row`);
    }
    return accept(decided(state, ev.mappingId, {
      ...row, chosen: ev.chosen, rejectedReason: null, decidedOn: state.meta.today,
    }));
  };

const handleRejectImportRow: Handler<'RejectImportRow'> = (state, ev) => {
  const row = state.workspace.importMappings[ev.mappingId];
  if (row === undefined) return reject('UNKNOWN_ENTITY', `no import row ${ev.mappingId}`);
  if (row.decidedOn !== null) {
    return reject('ILLEGAL_TRANSITION', `import row ${ev.mappingId} was already decided`);
  }
  if (ev.reason.trim().length === 0) {
    // A row dropped without a reason is a row nobody can audit later. Say why.
    return reject('BAD_PAYLOAD', 'rejecting an imported row requires a reason');
  }
  return accept(decided(state, ev.mappingId, {
    ...row, chosen: null, rejectedReason: ev.reason, decidedOn: state.meta.today,
  }));
};

export const simworldHandlers = {
  ImportRoster: handleImportRoster,
  ImportEvidenceBundle: handleImportEvidenceBundle,
  ResolveImportMapping: handleResolveImportMapping,
  RejectImportRow: handleRejectImportRow,
} satisfies HandlerSlice<
  | 'ImportRoster'
  | 'ImportEvidenceBundle'
  | 'ResolveImportMapping'
  | 'RejectImportRow'
>;
