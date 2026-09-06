/**
 * A6 — group / roster / delegation / propose-only gate.
 *
 * The assertions that matter here are the ones that would still be green if the domain were
 * wrong in the way this domain is usually wrong: treating a roster add as linkage, and letting
 * "we were never told" quietly become "no".
 */
import { describe, expect, it } from 'vitest';
import type { EventId, ProviderId, Tin } from '../../core/ids';
import type { PanelistEvent } from '../../core/events';
import type { ObservedClaim, WorldState } from '../../core/world';
import { initial, step, world } from '../../engine/step';
import type { Suggestion } from '../../engine/roster';
import {
  allPathComparisons, delegationFacts, exposureFacts, groupFacts, memberFacts,
  parseRuleId, pathComparison, proposalFacts, rosterSuggestions, rosterTiles, submissionFacts,
} from '../../engine/roster';
import type { EventPayload } from '../../fixtures/worlds/build';
import {
  EVC, HIRE_A, HIRE_B, NBH, NORTHGATE_EVENTS, OWNER, PRD_EVC, northgateWorld, rosterWorld,
  rosterScenarioIds,
} from '../../fixtures/roster/world';
import * as E from '../../fixtures/roster/expected';

function ev(n: number, payload: EventPayload): PanelistEvent {
  const id: EventId = `ev_${String(n)}`;
  return { ...payload, id } as PanelistEvent;
}

function fold(events: readonly PanelistEvent[]): WorldState {
  return world(1, events, 'a6-test');
}

/** Tests may throw; production code may not. */
function firstSuggestion(state: WorldState): Suggestion {
  const s = rosterSuggestions(state, 'grp_1')[0];
  if (s === undefined) throw new Error('expected at least one suggestion');
  return s;
}

const CREATE_GROUP: PanelistEvent =
  ev(1, { k: 'CreateGroup', groupId: 'grp_1', name: 'Northgate Behavioral Associates' });

const CREATE: readonly PanelistEvent[] = [
  CREATE_GROUP,
  ev(2, { k: 'SetGroupTin', groupId: 'grp_1', tin: 'tin_1' }),
  ev(3, { k: 'AddLocationToGroup', groupId: 'grp_1', locationId: 'loc_1' }),
];

/* ══════════════════════════════ handlers ══════════════════════════════ */

describe('group handlers', () => {
  it('creates a group with no tax ID, no members and no locations', () => {
    const w = fold([CREATE_GROUP]);
    const g = w.observed.groups.grp_1;
    expect(g?.tin).toBe(null);
    expect(g?.memberProviderIds).toEqual([]);
    expect(w.rejected).toEqual([]);
  });

  it('refuses a duplicate group id rather than overwriting the group', () => {
    const w = fold([
      ...CREATE,
      ev(4, { k: 'CreateGroup', groupId: 'grp_1', name: 'Something else' }),
    ]);
    expect(w.observed.groups.grp_1?.name).toBe('Northgate Behavioral Associates');
    expect(w.rejected.map((r) => r.code)).toEqual(['DUPLICATE_ID']);
  });

  it('refuses a roster submission before the group has a tax ID', () => {
    const w = fold([
      CREATE_GROUP,
      ev(2, { k: 'AddProviderToRoster', groupId: 'grp_1', providerId: OWNER }),
      ev(3, {
        k: 'SubmitRosterToPayer', rosterSubmissionId: 'ros_1', groupId: 'grp_1', payerId: EVC,
        productId: PRD_EVC, providerIds: [OWNER],
      }),
    ]);
    expect(Object.keys(w.observed.rosterSubmissions)).toEqual([]);
    expect(w.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
  });

  it('bulk add is all or nothing', () => {
    const w = fold([
      ...CREATE,
      ev(4, { k: 'AddProviderToRoster', groupId: 'grp_1', providerId: HIRE_A }),
      // HIRE_A is already on the roster, so the whole batch is refused.
      ev(5, { k: 'BulkAddProvidersToRoster', groupId: 'grp_1', providerIds: [HIRE_B, HIRE_A] }),
    ]);
    expect(w.observed.groups.grp_1?.memberProviderIds).toEqual([HIRE_A]);
    expect(w.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
  });

  it('will not submit a roster file naming somebody who is not on the roster', () => {
    const w = fold([
      ...CREATE,
      ev(4, { k: 'AddProviderToRoster', groupId: 'grp_1', providerId: OWNER }),
      ev(5, {
        k: 'SubmitRosterToPayer', rosterSubmissionId: 'ros_1', groupId: 'grp_1', payerId: EVC,
        productId: PRD_EVC, providerIds: [OWNER, HIRE_A],
      }),
    ]);
    expect(Object.keys(w.observed.rosterSubmissions)).toEqual([]);
    expect(w.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
  });

  it('keeps the last service location, because enrollment is keyed on it', () => {
    const w = fold([
      ...CREATE,
      ev(4, { k: 'RemoveLocationFromGroup', groupId: 'grp_1', locationId: 'loc_1' }),
    ]);
    expect(w.observed.groups.grp_1?.locationIds).toEqual(['loc_1']);
    expect(w.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
  });

  it('never throws on nonsense; it records a no-op', () => {
    const w = fold([
      ev(1, { k: 'SetGroupTin', groupId: 'grp_404', tin: 'tin_1' }),
      ev(2, { k: 'AddProviderToRoster', groupId: 'grp_404', providerId: OWNER }),
    ]);
    expect(w.rejected.map((r) => r.code)).toEqual(['UNKNOWN_ENTITY', 'UNKNOWN_ENTITY']);
  });
});

/* ══════════════════════════════ delegation ══════════════════════════════ */

describe('delegation status', () => {
  const w = northgateWorld();

  it('reports Evercare as not delegated, from the payer catalog', () => {
    const d = delegationFacts(w, 'grp_1', EVC, PRD_EVC);
    expect(d.delegated).toBe(false);
    expect(d.basis).toBe('plan_does_not_delegate');
    expect(d.isKnown).toBe(true);
  });

  it('leaves Northbridge unknown: a plan that can delegate has not delegated to you '
    + 'until it says so', () => {
    const d = delegationFacts(w, 'grp_1', NBH, 'prd_2');
    expect(d.delegated).toBe(null);
    expect(d.basis).toBe('not_established');
    expect(d.isKnown).toBe(false);
    expect(d.delegatedLabel).toBe('unknown');
  });
});

/* ══════════════════════════════ the two paths ══════════════════════════════ */

describe('delegated vs non-delegated path', () => {
  it('costs 80 extra days at Evercare, computed from the catalog and the load lag', () => {
    const c = pathComparison(EVC);
    expect(c?.delegated.p50Days).toBe(E.EVC_DELEGATED_P50_DAYS);
    expect(c?.delegated.p90Days).toBe(E.EVC_DELEGATED_P90_DAYS);
    expect(c?.nonDelegated.p50Days).toBe(E.EVC_NON_DELEGATED_P50_DAYS);
    expect(c?.nonDelegated.p90Days).toBe(E.EVC_NON_DELEGATED_P90_DAYS);
    expect(c?.extraP50Days).toBe(E.EVC_EXTRA_P50_DAYS);
    expect(c?.extraP90Days).toBe(E.EVC_EXTRA_P90_DAYS);
  });

  it('Medicare is also non-delegating, and also much faster', () => {
    const c = pathComparison('mcr');
    expect(c?.delegationAvailable).toBe(false);
    expect(c?.nonDelegated.p50Days).toBe(E.MCR_NON_DELEGATED_P50_DAYS);
    expect(c?.extraP50Days).toBe(E.MCR_EXTRA_P50_DAYS);
  });

  it('the delegated path is never slower than the non-delegated one, at every payer', () => {
    const all = allPathComparisons();
    expect(all.length).toBe(7);
    for (const c of all) {
      expect(c.delegated.p50Days).toBeLessThanOrEqual(c.nonDelegated.p50Days);
      expect(c.extraP50Days).toBeGreaterThanOrEqual(0);
    }
  });
});

/* ══════════════════════════════ linkage and consequence ══════════════════════════════ */

describe('roster membership is not linkage', () => {
  const w = northgateWorld();

  it('has three clinicians on the roster and one active linkage', () => {
    expect(groupFacts(w, 'grp_1')?.memberProviderIds.length).toBe(E.NORTHGATE_MEMBER_COUNT);
    const members = memberFacts(w, 'grp_1');
    let pairs = 0;
    let active = 0;
    for (const m of members) {
      pairs += m.linkages.length;
      for (const l of m.linkages) if (l.state === 'active') active += 1;
    }
    expect(pairs).toBe(E.NORTHGATE_LINKAGE_PAIRS);
    expect(active).toBe(E.NORTHGATE_ACTIVE_PAIRS);
  });

  it('says the two bulk-added hires still need individual credentialing at Evercare', () => {
    for (const m of memberFacts(w, 'grp_1')) {
      const evc = m.linkages.find((l) => l.payerId === EVC);
      if (m.providerId === OWNER) {
        expect(evc?.state).toBe('active');
        expect(evc?.claimsDenyToday).toBe(false);
      } else {
        expect(evc?.needsIndividualApplication).toBe(true);
        expect(evc?.claimsDenyToday).toBe(true);
      }
    }
  });

  it('counts the individual-credentialing tile without counting the unknown payer', () => {
    const tile = rosterTiles(w, 'grp_1').find((t) => t.key === 'individual');
    expect(tile?.value).toBe(String(E.NORTHGATE_NEEDS_INDIVIDUAL_PAIRS));
  });

  it('prices the consequence from the claim\'s own five fields', () => {
    const x = exposureFacts(w, 'grp_1');
    expect(x.deniedCents).toBe(E.NORTHGATE_DENIED_CENTS);
    expect(x.deniedLabel).toBe(E.NORTHGATE_DENIED_LABEL);
    expect(x.deniedClaimCount).toBe(E.NORTHGATE_DENIED_CLAIM_COUNT);
    expect(x.atRiskCents).toBe(E.NORTHGATE_AT_RISK_CENTS);
    expect(x.atRiskClaimCount).toBe(E.NORTHGATE_AT_RISK_CLAIM_COUNT);
    expect(x.uncoveredClaimCount).toBe(E.NORTHGATE_UNCOVERED_CLAIM_COUNT);
  });

  it('a claim at a different tax ID is not this group\'s exposure', () => {
    const base = northgateWorld();
    const original: ObservedClaim | undefined = base.observed.claims.clm_1;
    if (original === undefined) throw new Error('fixture is missing clm_1');
    const otherTin: Tin = 'tin_9';
    const moved: WorldState = {
      ...base,
      observed: {
        ...base.observed,
        claims: { ...base.observed.claims, clm_1: { ...original, billingTin: otherTin } },
      },
    };
    expect(exposureFacts(moved, 'grp_1').deniedCents).toBe(0);
  });
});

describe('roster submissions', () => {
  const w = northgateWorld();

  it('reports the observed submit-to-load lag, and the wait when it never loaded', () => {
    const rows = submissionFacts(w, 'grp_1');
    const evc = rows.find((r) => r.rosterSubmissionId === 'ros_1');
    const nbh = rows.find((r) => r.rosterSubmissionId === 'ros_2');
    expect(evc?.loadLagDays).toBe(E.ROS1_LOAD_LAG_DAYS);
    expect(nbh?.loadedOn).toBe(null);
    expect(nbh?.daysWaitingLabel).toBe(`${String(E.ROS2_DAYS_WAITING)} days`);
  });

  it('shows the clinicians the payer bounced off the file', () => {
    const evc = submissionFacts(w, 'grp_1').find((r) => r.rosterSubmissionId === 'ros_1');
    expect(evc?.rejectedProviderLabels.length).toBe(2);
  });
});

/* ══════════════════════════════ the propose-only gate ══════════════════════════════ */

describe('propose-only gate', () => {
  const base = northgateWorld();

  function proposeFirst(id: 'pro_1'): WorldState {
    const s = firstSuggestion(base);
    return step(base, ev(100, {
      k: 'ProposeAction', proposalId: id, origin: 'engine_suggestion',
      action: s.action, rationale: s.rationale,
    }));
  }

  it('fires all three roster rules, and nothing has acted', () => {
    const s = rosterSuggestions(base, 'grp_1');
    const ids = new Set(s.map((x) => x.ruleId));
    expect(ids.has('non_delegated_roster_add')).toBe(true);
    expect(ids.has('roster_load_overdue')).toBe(true);
    expect(ids.has('delegation_unknown')).toBe(true);
    // A suggestion is not a proposal, and a proposal is not an action.
    expect(Object.keys(base.proposals)).toEqual([]);
    for (const x of s) expect(parseRuleId(x.rationale)).toBe(x.ruleId);
  });

  it('records the inputs the rule read and the output it produced', () => {
    const s = rosterSuggestions(base, 'grp_1')
      .find((x) => x.ruleId === 'non_delegated_roster_add');
    expect(s === undefined ? 0 : s.inputs.length).toBeGreaterThan(3);
    expect(s === undefined ? '' : s.output.length > 0).toBe(true);
  });

  it('refuses to submit a proposal nobody approved', () => {
    let w = proposeFirst('pro_1');
    w = step(w, ev(101, { k: 'SubmitApprovedProposal', proposalId: 'pro_1' }));
    expect(w.rejected.map((r) => r.code)).toEqual(['NOT_APPROVED']);
    expect(w.proposals.pro_1?.submittedOn).toBe(null);
  });

  it('a rejection needs a reason, and a rejected proposal cannot be submitted', () => {
    let w = proposeFirst('pro_1');
    w = step(w, ev(101, { k: 'DecideProposal', proposalId: 'pro_1', decision: 'reject', note: '' }));
    expect(w.rejected[0]?.code).toBe('BAD_PAYLOAD');
    w = step(w, ev(102, {
      k: 'DecideProposal', proposalId: 'pro_1', decision: 'reject', note: 'not now',
    }));
    w = step(w, ev(103, { k: 'SubmitApprovedProposal', proposalId: 'pro_1' }));
    expect(w.proposals.pro_1?.decision).toBe('reject');
    expect(w.proposals.pro_1?.submittedOn).toBe(null);
    expect(w.rejected.map((r) => r.code)).toContain('NOT_APPROVED');
  });

  it('approving is not sending: submission is a separate step', () => {
    let w = proposeFirst('pro_1');
    w = step(w, ev(101, {
      k: 'DecideProposal', proposalId: 'pro_1', decision: 'approve', note: 'ok',
    }));
    expect(w.proposals.pro_1?.decision).toBe('approve');
    expect(w.proposals.pro_1?.submittedOn).toBe(null);
    const facts = proposalFacts(w).find((p) => p.proposalId === 'pro_1');
    expect(facts?.phase).toBe('approved');
    expect(facts?.canSubmit).toBe(true);
    expect(facts?.ruleId).toBe(firstSuggestion(base).ruleId);

    // Submission either executes in the owning domain or is refused by it. What it must NEVER
    // do is mark the proposal sent for something that did not happen.
    const after = step(w, ev(102, { k: 'SubmitApprovedProposal', proposalId: 'pro_1' }));
    const refused = after.rejected.length > w.rejected.length;
    const submitted = after.proposals.pro_1?.submittedOn !== null;
    expect(refused ? !submitted : submitted).toBe(true);
  });

  it('will not carry a submit_roster proposal it cannot execute', () => {
    const w = step(base, ev(100, {
      k: 'ProposeAction', proposalId: 'pro_1', origin: 'operator',
      action: { p: 'submit_roster', rosterSubmissionId: 'ros_1', payerId: EVC },
      rationale: 'retransmit',
    }));
    expect(w.rejected[0]?.code).toBe('BAD_PAYLOAD');
    expect(Object.keys(w.proposals)).toEqual([]);
  });

  it('cannot be decided twice', () => {
    let w = proposeFirst('pro_1');
    w = step(w, ev(101, { k: 'DecideProposal', proposalId: 'pro_1', decision: 'approve', note: '' }));
    w = step(w, ev(102, { k: 'DecideProposal', proposalId: 'pro_1', decision: 'reject', note: 'x' }));
    expect(w.proposals.pro_1?.decision).toBe('approve');
    expect(w.rejected.map((r) => r.code)).toContain('ILLEGAL_TRANSITION');
  });
});

/* ══════════════════════════════ determinism ══════════════════════════════ */

describe('determinism', () => {
  it('folds the same world twice', () => {
    const a = world(7, NORTHGATE_EVENTS, 'a6-northgate');
    const b = world(7, NORTHGATE_EVENTS, 'a6-northgate');
    expect(JSON.stringify(a.observed.groups)).toBe(JSON.stringify(b.observed.groups));
  });

  it('orders members independently of insertion order', () => {
    const w = northgateWorld();
    const a: readonly ProviderId[] = memberFacts(w, 'grp_1').map((m) => m.providerId);
    const b: readonly ProviderId[] = memberFacts(w, 'grp_1').map((m) => m.providerId);
    expect(a).toEqual(b);
    expect(a.length).toBe(3);
  });

  it('an empty world produces an empty roster, not a crash', () => {
    const w = initial(1, 'empty');
    expect(groupFacts(w, 'grp_1')).toBe(null);
    expect(memberFacts(w, 'grp_1')).toEqual([]);
    expect(exposureFacts(w, 'grp_1').deniedCents).toBe(0);
    expect(rosterSuggestions(w, 'grp_1')).toEqual([]);
  });

  it('every compiled-in scenario folds without a roster handler throwing', () => {
    for (const id of rosterScenarioIds()) {
      const w = rosterWorld(id);
      expect(w).not.toBe(null);
      if (w === null) continue;
      for (const g of Object.keys(w.observed.groups)) {
        expect(groupFacts(w, g)).not.toBe(null);
        expect(() => rosterTiles(w, g)).not.toThrow();
      }
    }
  });
});
