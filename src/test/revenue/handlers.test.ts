/**
 * A3 — the eleven revenue handlers. `step` NEVER throws: an illegal event becomes a recorded
 * no-op in `state.rejected`, because a shared URL must never brick.
 */
import { describe, expect, it } from 'vitest';
import { epochDay, isoDate, minutes } from '../../core/brand';
import type { PanelistEvent } from '../../core/events';
import { initial, step, world } from '../../engine/step';
import { claimMoney, feeScheduleEntry, orderedClaims } from '../../engine/revenue';
import { grain, LOC1, PRD_MCR, PRV1, TIN1 } from '../../fixtures/worlds/build';
import { SCENARIOS } from '../../fixtures/worlds/index';

const GRAIN = grain(PRV1, 'mcr', PRD_MCR, TIN1, LOC1);

/**
 * A bare world. NOTE: `SetProviderLicenseType` belongs to A5 and is still a stub, so no
 * provider record exists yet and the license differential is genuinely unknown. That is why
 * every fee-schedule assertion here passes the license type explicitly.
 */
function base() {
  return initial(7, 'handlers');
}

const REVENUE_KINDS: ReadonlySet<string> = new Set([
  'CreateClaim', 'SubmitClaim', 'ResubmitClaim', 'AppealClaim', 'VoidClaim',
  'WriteOffClaim', 'ReverseWriteOff', 'RecordPatientPayment', 'HoldClaim',
  'ReleaseClaimHold', 'SetFeeScheduleOverride',
]);

import type { RejectedEvent, WorldState } from '../../core/world';

function revenueRejections(s: WorldState): readonly RejectedEvent[] {
  return s.rejected.filter((r) => REVENUE_KINDS.has(String(r.k)));
}

const createClaim: PanelistEvent = {
  id: 'ev_1',
  k: 'CreateClaim',
  claimId: 'clm_1',
  grain: GRAIN,
  dosIso: isoDate('2026-01-05'),
  lines: [{
    claimLineId: 'cln_1', cpt: '90837', units: 1, minutes: minutes(55),
    chargeCents: 20000, modifiers: [], placeOfService: '11', diagnosisCodes: ['F41.1'],
  }],
};

describe('CreateClaim', () => {
  it('records the claim on its OWN 5-tuple, not the provider record', () => {
    const s = step(base(), createClaim);
    const c = s.observed.claims['clm_1'];
    expect(c?.billingTin).toBe(TIN1);
    expect(c?.serviceLocationId).toBe(LOC1);
    expect(c?.renderingProviderId).toBe(PRV1);
    expect(revenueRejections(s)).toHaveLength(0);
  });

  it('rejects a duplicate id as a recorded no-op', () => {
    const s = step(step(base(), createClaim), { ...createClaim, id: 'ev_2' });
    expect(Object.keys(s.observed.claims)).toHaveLength(1);
    expect(s.rejected.at(-1)?.code).toBe('DUPLICATE_ID');
  });

  it('rejects a date that is not a calendar date', () => {
    const s = step(base(), { ...createClaim, dosIso: isoDate('2026-02-30') });
    expect(s.rejected.at(-1)?.code).toBe('BAD_PAYLOAD');
  });

  it('rejects a claim with no lines', () => {
    const s = step(base(), { ...createClaim, lines: [] });
    expect(s.rejected.at(-1)?.code).toBe('BAD_PAYLOAD');
  });

  it('rejects 90840 standing alone', () => {
    const s = step(base(), {
      ...createClaim,
      lines: [{
        claimLineId: 'cln_1', cpt: '90840', units: 1, minutes: minutes(30),
        chargeCents: 9000, modifiers: [], placeOfService: '11', diagnosisCodes: ['F41.1'],
      }],
    });
    expect(s.rejected.at(-1)?.code).toBe('BAD_PAYLOAD');
  });
});

describe('the claim lifecycle', () => {
  it('a filed claim cannot be filed twice', () => {
    let s = step(base(), createClaim);
    s = step(s, { id: 'ev_2', k: 'SubmitClaim', claimId: 'clm_1' });
    expect(s.observed.claims['clm_1']?.lifecycle).toBe('submitted');
    s = step(s, { id: 'ev_3', k: 'SubmitClaim', claimId: 'clm_1' });
    expect(s.rejected.at(-1)?.code).toBe('ILLEGAL_TRANSITION');
  });

  it('a hold blocks filing until it is released, and never pauses the clock', () => {
    let s = step(base(), createClaim);
    const until = epochDay(s.meta.today + 20);
    s = step(s, { id: 'ev_2', k: 'HoldClaim', claimId: 'clm_1', untilDay: until, reason: 'waiting on the effective date' });
    expect(s.observed.claims['clm_1']?.heldUntilDay).toBe(until);
    s = step(s, { id: 'ev_3', k: 'SubmitClaim', claimId: 'clm_1' });
    expect(s.rejected.at(-1)?.code).toBe('ILLEGAL_TRANSITION');
    s = step(s, { id: 'ev_4', k: 'ReleaseClaimHold', claimId: 'clm_1' });
    s = step(s, { id: 'ev_5', k: 'SubmitClaim', claimId: 'clm_1' });
    expect(s.observed.claims['clm_1']?.submittedOn).not.toBeNull();
  });

  it('a replacement is a NEW claim that points back, never a rewrite', () => {
    let s = step(base(), createClaim);
    s = step(s, { id: 'ev_2', k: 'SubmitClaim', claimId: 'clm_1' });
    s = step(s, {
      id: 'ev_3', k: 'ResubmitClaim', claimId: 'clm_1', newClaimId: 'clm_2',
      frequencyCode: '7', changes: [{ c: 'tin', tin: 'tin_2' }],
    });
    expect(s.observed.claims['clm_1']?.replacedByClaimId).toBe('clm_2');
    expect(s.observed.claims['clm_1']?.submittedOn).not.toBeNull();
    expect(s.observed.claims['clm_2']?.replacesClaimId).toBe('clm_1');
    expect(s.observed.claims['clm_2']?.billingTin).toBe('tin_2');
    expect(s.observed.claims['clm_2']?.submittedOn).toBeNull();
  });

  it('a write-off can be reversed exactly once per write-off', () => {
    let s = step(base(), createClaim);
    s = step(s, { id: 'ev_2', k: 'WriteOffClaim', claimId: 'clm_1', amountCents: 5000, reason: 'timely_filing_expired' });
    expect(claimMoney(s, orderedClaims(s)[0] ?? mustFail()).writeOffCents).toBe(5000);
    s = step(s, { id: 'ev_3', k: 'ReverseWriteOff', claimId: 'clm_1', reason: 'filed in time after all' });
    expect(claimMoney(s, orderedClaims(s)[0] ?? mustFail()).writeOffCents).toBe(0);
    s = step(s, { id: 'ev_4', k: 'ReverseWriteOff', claimId: 'clm_1', reason: 'again' });
    expect(s.rejected.at(-1)?.code).toBe('ILLEGAL_TRANSITION');
  });

  it('a negative write-off is rejected', () => {
    const s = step(step(base(), createClaim), {
      id: 'ev_2', k: 'WriteOffClaim', claimId: 'clm_1', amountCents: -100, reason: 'other',
    });
    expect(s.rejected.at(-1)?.code).toBe('BAD_PAYLOAD');
  });

  it('an unknown claim id is a recorded no-op, not a throw', () => {
    const s = step(base(), { id: 'ev_9', k: 'SubmitClaim', claimId: 'clm_404' });
    expect(s.rejected.at(-1)?.code).toBe('UNKNOWN_ENTITY');
  });
});

function mustFail(): never {
  throw new Error('the fixture has no claims');
}

describe('SetFeeScheduleOverride affects projections only', () => {
  it('changes the contracted rate used for a projection', () => {
    let s = base();
    expect(feeScheduleEntry(s, 'mcr', PRD_MCR, '90837', 'LMFT').allowedCents).toBe(12525);
    s = step(s, {
      id: 'ev_2', k: 'SetFeeScheduleOverride', payerId: 'mcr', productId: PRD_MCR,
      cpt: '90837', allowedCents: 13000,
    });
    const e = feeScheduleEntry(s, 'mcr', PRD_MCR, '90837', 'LMFT');
    expect(e.allowedCents).toBe(13000);
    expect(e.isOverride).toBe(true);
    expect(e.provenance).toBe('user');
  });

  it('rejects a negative rate', () => {
    const s = step(base(), {
      id: 'ev_2', k: 'SetFeeScheduleOverride', payerId: 'mcr', productId: PRD_MCR,
      cpt: '90837', allowedCents: -1,
    });
    expect(s.rejected.at(-1)?.code).toBe('BAD_PAYLOAD');
  });
});

describe('the shipped scenarios actually produce claims', () => {
  for (const s of SCENARIOS) {
    it(`${s.scenarioId} rejects no revenue event`, () => {
      const state = world(s.seed, s.events, s.scenarioId);
      const bad = revenueRejections(state);
      expect(bad.map((r) => `${String(r.k)}:${r.code}:${r.detail}`)).toEqual([]);
    });
  }

  it('the default demo has a ledger with money on it', () => {
    const s = SCENARIOS[0];
    expect(s).toBeDefined();
    if (s === undefined) return;
    const state = world(s.seed, s.events, s.scenarioId);
    const claims = orderedClaims(state);
    expect(claims.length).toBeGreaterThan(0);
    for (const c of claims) {
      expect(claimMoney(state, c).chargeCents).toBeGreaterThan(0);
    }
  });
});
