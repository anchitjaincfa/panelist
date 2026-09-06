/**
 * The enrollment grain, and THE seam bug: a claim joins on its OWN five-tuple.
 */
import { describe, expect, it } from 'vitest';
import { claimGrain, grainEquals, segmentKey } from '../../core/grain';
import type { ObservedProvider } from '../../core/world';
import { claimEnrollmentJoin, enrollmentGrainRows, signalsForClaim } from '../../engine/enrollment';
import { step } from '../../engine/step';
import type { EventId } from '../../core/ids';
import { FIXTURE_IDS, rosterLagWorld, tinMismatchWorld } from '../../fixtures/enrollment/index';

function claimOf(state: typeof tinMismatchWorld, id: string) {
  const c = state.observed.claims[id];
  if (c === undefined) throw new Error(`fixture is missing ${id}`);
  return c;
}

describe('the enrollment grain is five-dimensional', () => {
  it('renders the term date INCLUSIVE while storing the range half-open', () => {
    const rows = enrollmentGrainRows(tinMismatchWorld);
    expect(rows.length).toBe(1);
    const row = rows[0];
    if (row === undefined) throw new Error('no row');
    // The fixture segment is open-ended, so the payer-shaped term date is absent, not day 0.
    expect(row.termDateInclusive).toBeNull();
    expect(row.knownFrom).toBeGreaterThan(row.effectiveFrom);
  });

  it('only shows segments the operator could already know about', () => {
    const future = {
      ...tinMismatchWorld,
      meta: { ...tinMismatchWorld.meta, today: tinMismatchWorld.observed.enrollmentSegments[0]
        ? tinMismatchWorld.meta.startDay
        : tinMismatchWorld.meta.today },
    };
    // startDay (2026-01-05) precedes knownFrom (2026-02-01): the row is not knowable yet.
    expect(enrollmentGrainRows(future).length).toBe(0);
  });

  it('gives every segment a stable identity of grainKey@effectiveFrom', () => {
    const seg = tinMismatchWorld.observed.enrollmentSegments[0];
    if (seg === undefined) throw new Error('no segment');
    expect(segmentKey(seg)).toContain('@');
  });
});

describe('I8 locally · the claim-to-enrollment join uses the CLAIM tuple', () => {
  it('does not move when the provider record current tax ID changes', () => {
    const claim = claimOf(tinMismatchWorld, 'clm_1');
    const before = claimEnrollmentJoin(tinMismatchWorld, claim);

    const ev = {
      id: 'ev_1' as EventId,
      k: 'SetProviderField' as const,
      providerId: FIXTURE_IDS.PRV1,
      field: 'primaryTin' as const,
      value: FIXTURE_IDS.TIN_SOLO,
    };
    const after = step(tinMismatchWorld, ev);

    // Whether A5's handler accepted the event or recorded it as a no-op, the join is unmoved,
    // because the join never reads the provider record at all.
    const patched: ObservedProvider | undefined = after.observed.providers[FIXTURE_IDS.PRV1];
    void patched;
    const afterJoin = claimEnrollmentJoin(after, claimOf(after, 'clm_1'));
    expect(afterJoin).toEqual(before);
  });

  it('resolves the tuple from the claim fields, not the provider defaults', () => {
    const claim = claimOf(tinMismatchWorld, 'clm_1');
    const provider = tinMismatchWorld.observed.providers[FIXTURE_IDS.PRV1];
    if (provider === undefined) throw new Error('no provider');
    // The fixture is built so these DISAGREE. That disagreement is the whole test.
    const currentTin = provider.primaryTin;
    if (currentTin === null) throw new Error('fixture provider has no current tax ID');
    expect(currentTin).not.toBe(claim.billingTin);
    const g = claimGrain(claim);
    expect(g.tin).toBe(claim.billingTin);
    expect(grainEquals(g, { ...g, tin: currentTin })).toBe(false);
    // And no segment exists at the claim tuple, which is why it denied.
    expect(claimEnrollmentJoin(tinMismatchWorld, claim)).toBeNull();
  });

  it('sees the sibling tuple that IS active on the date of service', () => {
    const claim = claimOf(tinMismatchWorld, 'clm_1');
    const kinds = signalsForClaim(tinMismatchWorld, claim).map((s) => s.kind);
    expect(kinds).toContain('other_tin_active_on_dos');
    expect(kinds).toContain('no_knowable_segment_covers_dos');
  });
});

describe('the roster-load window is visible in the grain', () => {
  it('flags a covering segment that only became knowable after the claim went out', () => {
    const claim = claimOf(rosterLagWorld, 'clm_1');
    const seg = claimEnrollmentJoin(rosterLagWorld, claim);
    expect(seg).not.toBeNull();
    const kinds = signalsForClaim(rosterLagWorld, claim).map((s) => s.kind);
    expect(kinds).toContain('covering_segment_known_after_claim_submitted');
    expect(kinds).toContain('segment_covers_dos_and_active');
  });
});
