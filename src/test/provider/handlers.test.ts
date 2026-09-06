/**
 * The fourteen provider events, driven through the real reducer.
 *
 * `step` never throws: every illegal event becomes a recorded no-op in `state.rejected`, and
 * these tests assert the CODE, not just that something went wrong.
 */
import { describe, expect, it } from 'vitest';
import { isoDate } from '../../core/brand';
import type { PanelistEvent } from '../../core/events';
import type { EventId } from '../../core/ids';
import type { WorldState } from '../../core/world';
import { initial, step } from '../../engine/step';
import { fromIso } from '../../engine/dates';
import type { EventPayload } from '../../fixtures/worlds/build';
import { FIXTURE_NPIS } from '../../fixtures/names';

/** `EventPayload` is the DISTRIBUTIVE omit: a plain `Omit` collapses the event union. */
type Payload = EventPayload;

function run(payloads: readonly Payload[], from?: WorldState): WorldState {
  let s = from ?? initial(101, 'test');
  let n = 0;
  for (const p of payloads) {
    n += 1;
    const id: EventId = `ev_${String(n)}`;
    s = step(s, { ...p, id } as PanelistEvent);
  }
  return s;
}

const NPI = FIXTURE_NPIS[0] ?? '';

const BASE: readonly Payload[] = [
  { k: 'SetProviderField', providerId: 'prv_1', field: 'legalName', value: 'Doreen Teagarden' },
  { k: 'SetProviderLicenseType', providerId: 'prv_1', licenseType: 'LMFT' },
];

describe('provider field handlers', () => {
  it('creates the provider on first write — there is no CreateProvider event', () => {
    const s = run(BASE);
    expect(s.rejected).toEqual([]);
    expect(s.observed.providers['prv_1']?.legalName).toBe('Doreen Teagarden');
    expect(s.observed.providers['prv_1']?.licenseType).toBe('LMFT');
  });

  it('accepts a valid NPI and rejects a textbook-Luhn one', () => {
    const ok = run([...BASE, { k: 'SetProviderField', providerId: 'prv_1', field: 'npi', value: NPI }]);
    expect(ok.rejected).toEqual([]);
    expect(ok.observed.providers['prv_1']?.npi).toBe(NPI);

    const bad = run([...BASE, { k: 'SetProviderField', providerId: 'prv_1', field: 'npi', value: '1234567890' }]);
    expect(bad.rejected[0]?.code).toBe('BAD_PAYLOAD');
    expect(bad.observed.providers['prv_1']?.npi).toBeNull();
  });

  it('rejects a taxonomy code that is not ten characters', () => {
    const s = run([...BASE, { k: 'SetProviderTaxonomy', providerId: 'prv_1', taxonomyCode: '106H' }]);
    expect(s.rejected[0]?.code).toBe('BAD_PAYLOAD');
  });

  it('stores languages as a sorted list', () => {
    const s = run([...BASE, {
      k: 'SetProviderField', providerId: 'prv_1', field: 'languages', value: 'Spanish, English',
    }]);
    expect(s.observed.providers['prv_1']?.languages).toEqual(['English', 'Spanish']);
  });
});

describe('licence and document handlers', () => {
  const licence: Payload = {
    k: 'AddLicense', providerId: 'prv_1', documentId: 'doc_1', state: 'OK',
    licenseNumber: 'LMFT-OK-20418', expiresIso: isoDate('2027-06-30'),
  };

  it('AddLicense creates both the licence record and the document', () => {
    const s = run([...BASE, licence]);
    expect(s.rejected).toEqual([]);
    expect(s.observed.providers['prv_1']?.licenses.length).toBe(1);
    expect(s.observed.documents['doc_1']?.kind).toBe('license');
    expect(s.observed.documents['doc_1']?.expiresIso).toBe('2027-06-30');
  });

  it('rejects a duplicate document id', () => {
    const s = run([...BASE, licence, {
      k: 'AddDocument', documentId: 'doc_1', subject: { s: 'provider', providerId: 'prv_1' },
      kind: 'w9', label: 'W-9', issuedIso: null, expiresIso: null,
    }]);
    expect(s.rejected[0]?.code).toBe('DUPLICATE_ID');
  });

  it('refuses a DEA registration for a non-prescriber', () => {
    const s = run([...BASE, {
      k: 'AddDocument', documentId: 'doc_2', subject: { s: 'provider', providerId: 'prv_1' },
      kind: 'dea_registration', label: 'DEA', issuedIso: null, expiresIso: isoDate('2027-01-01'),
    }]);
    expect(s.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
    expect(s.rejected[0]?.detail).toContain('prescribers only');
    expect(s.observed.documents['doc_2']).toBeUndefined();
  });

  it('accepts a DEA registration for a PMHNP', () => {
    const s = run([
      { k: 'SetProviderField', providerId: 'prv_1', field: 'legalName', value: 'Curtis Hollingsworth' },
      { k: 'SetProviderLicenseType', providerId: 'prv_1', licenseType: 'PMHNP' },
      {
        k: 'AddDocument', documentId: 'doc_2', subject: { s: 'provider', providerId: 'prv_1' },
        kind: 'dea_registration', label: 'DEA', issuedIso: null, expiresIso: isoDate('2027-01-01'),
      },
    ]);
    expect(s.rejected).toEqual([]);
    expect(s.observed.documents['doc_2']?.kind).toBe('dea_registration');
  });

  it('ReplaceDocument chains the old to the new and moves the licence record with it', () => {
    const s = run([...BASE, licence, {
      k: 'ReplaceDocument', documentId: 'doc_1', newDocumentId: 'doc_2',
      label: 'OK licence LMFT-OK-20418 (renewed)', issuedIso: null,
      expiresIso: isoDate('2029-06-30'),
    }]);
    expect(s.rejected).toEqual([]);
    expect(s.observed.documents['doc_1']?.replacedByDocumentId).toBe('doc_2');
    expect(s.observed.providers['prv_1']?.licenses[0]?.documentId).toBe('doc_2');
    expect(s.observed.providers['prv_1']?.licenses[0]?.expiresIso).toBe('2029-06-30');
  });

  it('RemoveDocument needs a reason and drops the licence record', () => {
    const noReason = run([...BASE, licence, {
      k: 'RemoveDocument', documentId: 'doc_1', reason: '  ',
    }]);
    expect(noReason.rejected[0]?.code).toBe('BAD_PAYLOAD');

    const s = run([...BASE, licence, {
      k: 'RemoveDocument', documentId: 'doc_1', reason: 'Filed under the wrong state.',
    }]);
    expect(s.rejected).toEqual([]);
    expect(s.observed.documents['doc_1']?.removedOn).not.toBeNull();
    expect(s.observed.providers['prv_1']?.licenses.length).toBe(0);
  });
});

describe('work-history handlers', () => {
  const jobs: readonly Payload[] = [
    {
      k: 'AddWorkHistorySegment', providerId: 'prv_1', segmentIndexHint: 0,
      employer: 'Cross Timbers Psychology', fromIso: isoDate('2021-08-16'),
      toIso: isoDate('2025-12-31'),
    },
    {
      k: 'AddWorkHistorySegment', providerId: 'prv_1', segmentIndexHint: 1,
      employer: 'Red Fork Counseling', fromIso: isoDate('2026-03-02'), toIso: null,
    },
  ];

  it('keeps segments in date order and rejects a duplicate', () => {
    const s = run([...BASE, ...jobs, jobs[0] as Payload]);
    expect(s.observed.providers['prv_1']?.workHistory.map((x) => x.employer))
      .toEqual(['Cross Timbers Psychology', 'Red Fork Counseling']);
    expect(s.rejected[0]?.code).toBe('DUPLICATE_ID');
  });

  it('rejects a segment that ends before it starts', () => {
    const s = run([...BASE, {
      k: 'AddWorkHistorySegment', providerId: 'prv_1', segmentIndexHint: 0, employer: 'X',
      fromIso: isoDate('2026-01-01'), toIso: isoDate('2025-01-01'),
    }]);
    expect(s.rejected[0]?.code).toBe('BAD_PAYLOAD');
  });

  it('stores the explanation verbatim against the role that follows the gap', () => {
    const answer = 'Closed the group practice and spent the winter setting up my own.';
    const s = run([...BASE, ...jobs, {
      k: 'ExplainWorkHistoryGap', providerId: 'prv_1', gapFromIso: isoDate('2026-01-01'),
      gapToIso: isoDate('2026-03-01'), explanation: answer,
    }]);
    expect(s.rejected).toEqual([]);
    const seg = s.observed.providers['prv_1']?.workHistory
      .filter((x) => x.employer === 'Red Fork Counseling')[0];
    expect(seg?.gapExplanation).toBe(answer);
  });

  it('refuses an empty explanation — only the applicant can write one', () => {
    const s = run([...BASE, ...jobs, {
      k: 'ExplainWorkHistoryGap', providerId: 'prv_1', gapFromIso: isoDate('2026-01-01'),
      gapToIso: isoDate('2026-03-01'), explanation: '   ',
    }]);
    expect(s.rejected[0]?.code).toBe('BAD_PAYLOAD');
  });

  it('refuses to explain a gap that does not border a recorded role', () => {
    const s = run([...BASE, ...jobs, {
      k: 'ExplainWorkHistoryGap', providerId: 'prv_1', gapFromIso: isoDate('2024-01-01'),
      gapToIso: isoDate('2024-06-01'), explanation: 'Something.',
    }]);
    expect(s.rejected[0]?.code).toBe('UNKNOWN_ENTITY');
  });

  it('RemoveWorkHistorySegment matches on the dates it was given', () => {
    const s = run([...BASE, ...jobs, {
      k: 'RemoveWorkHistorySegment', providerId: 'prv_1', fromIso: isoDate('2026-03-02'),
      toIso: null,
    }]);
    expect(s.rejected).toEqual([]);
    expect(s.observed.providers['prv_1']?.workHistory.length).toBe(1);
  });
});

describe('CAQH handlers', () => {
  it('AttestCaqh stamps the world clock, not a wall clock', () => {
    const s = run([...BASE, { k: 'AdvanceClock', days: 10 }, { k: 'AttestCaqh', providerId: 'prv_1' }]);
    expect(s.observed.providers['prv_1']?.caqh.lastAttestedOn)
      .toBe(fromIso('2026-01-15'));
  });

  it('authorizes plans, keeps them in payer order, and is idempotent', () => {
    const s = run([...BASE,
      { k: 'AuthorizePayerInCaqh', providerId: 'prv_1', payerId: 'mrd' },
      { k: 'AuthorizePayerInCaqh', providerId: 'prv_1', payerId: 'nbh' },
      { k: 'AuthorizePayerInCaqh', providerId: 'prv_1', payerId: 'nbh' },
    ]);
    expect(s.rejected).toEqual([]);
    expect(s.observed.providers['prv_1']?.caqh.authorizedPayerIds).toEqual(['nbh', 'mrd']);
  });

  it('refuses to authorize Medicare, which enrolls through PECOS and never reads CAQH', () => {
    const s = run([...BASE, { k: 'AuthorizePayerInCaqh', providerId: 'prv_1', payerId: 'mcr' }]);
    expect(s.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
    expect(s.rejected[0]?.detail).toContain('PECOS');
  });

  it('revoking a plan that was never authorized is a recorded no-op', () => {
    const s = run([...BASE, {
      k: 'RevokePayerAuthorizationInCaqh', providerId: 'prv_1', payerId: 'cbh',
    }]);
    expect(s.rejected[0]?.code).toBe('UNKNOWN_ENTITY');
  });

  it('CompleteCaqhSection is ordered and idempotent', () => {
    const s = run([...BASE,
      { k: 'CompleteCaqhSection', providerId: 'prv_1', section: 'work_history' },
      { k: 'CompleteCaqhSection', providerId: 'prv_1', section: 'personal' },
      { k: 'CompleteCaqhSection', providerId: 'prv_1', section: 'personal' },
    ]);
    expect(s.rejected).toEqual([]);
    expect(s.observed.providers['prv_1']?.caqh.completedSections)
      .toEqual(['personal', 'work_history']);
  });

  it('every provider event against an unknown provider is a recorded no-op, never a throw', () => {
    const s = run([
      { k: 'AttestCaqh', providerId: 'prv_9' },
      { k: 'RemoveWorkHistorySegment', providerId: 'prv_9', fromIso: isoDate('2020-01-01'), toIso: null },
      { k: 'CompleteCaqhSection', providerId: 'prv_9', section: 'personal' },
    ]);
    expect(s.rejected.length).toBe(3);
    for (const r of s.rejected) expect(r.code).toBe('UNKNOWN_ENTITY');
  });
});
