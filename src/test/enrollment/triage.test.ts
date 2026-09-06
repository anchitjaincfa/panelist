/**
 * Denial triage. The output is a RANKED LIST that never overclaims, and ABSTAIN is a
 * first-class answer that carries no confidence.
 */
import { describe, expect, it } from 'vitest';
import { carcDefinition } from '../../data/rulebook/carc';
import { HYPOTHESIS_FAMILIES } from '../../data/rulebook/enrollment';
import {
  amountAtRiskCents, appealDeadline, discriminatingProbes, timelyFilingDeadline, totalAtRiskCents,
  triageAll, triageClaim,
} from '../../engine/enrollment';
import { addDays } from '../../engine/dates';
import { payer } from '../../data/rulebook/payers';
import {
  insufficientEvidenceWorld, rosterLagWorld, tinMismatchWorld, twelveDenialWorld,
} from '../../fixtures/enrollment/index';

function triage(state: Parameters<typeof triageAll>[0], id: string) {
  const t = triageClaim(state, id);
  if (t === null) throw new Error(`no triage for ${id}`);
  return t;
}

describe('the reasoner never names a cause it cannot describe', () => {
  it('has no OTHER_UNMODELED family, and never emits one', () => {
    for (const f of HYPOTHESIS_FAMILIES) {
      expect(String(f).toUpperCase()).not.toContain('UNMODEL');
      expect(String(f).toUpperCase()).not.toContain('OTHER');
    }
    const emitted = new Set<string>();
    for (const state of [tinMismatchWorld, rosterLagWorld, twelveDenialWorld, insufficientEvidenceWorld]) {
      for (const t of triageAll(state)) {
        for (const h of t.hypotheses) emitted.add(h.family);
      }
    }
    for (const f of emitted) expect(HYPOTHESIS_FAMILIES).toContain(f);
  });

  it('carries the CO-B7 caveat verbatim from the rulebook', () => {
    const t = triage(tinMismatchWorld, 'clm_1');
    const def = carcDefinition('CO-B7');
    if (def === null || def.doesNotProve === null) throw new Error('rulebook lost CO-B7');
    expect(t.whatThatDoesNotProve).toContain(def.doesNotProve);
  });
});

describe('ranking points at an entity tuple, not a label', () => {
  it('ranks the TIN mismatch first and implicates the OTHER tuple', () => {
    const t = triage(tinMismatchWorld, 'clm_1');
    expect(t.outcome.t).toBe('ranked');
    if (t.outcome.t !== 'ranked') return;
    expect(t.outcome.top.family).toBe('tin_mismatch');
    // The implicated tuple is the one that IS active — a different tax ID from the claim's.
    expect(t.outcome.top.implicates.tin).not.toBe(t.grain.tin);
    expect(t.outcome.top.implicates.payerId).toBe(t.grain.payerId);
    expect(t.outcome.top.implicates.rangeLabel.length).toBeGreaterThan(0);
  });

  it('ranks the roster-load lag first when the effective date does cover the session', () => {
    const t = triage(rosterLagWorld, 'clm_1');
    expect(t.outcome.t).toBe('ranked');
    if (t.outcome.t !== 'ranked') return;
    expect(t.outcome.top.family).toBe('roster_load_lag');
    expect(t.outcome.top.supportingEvidenceIds.length).toBeGreaterThan(0);
  });

  it('ranks the group-linkage defect first across twelve denials at a non-delegated payer', () => {
    const t = triage(twelveDenialWorld, 'clm_1');
    expect(t.outcome.t).toBe('ranked');
    if (t.outcome.t !== 'ranked') return;
    expect(t.outcome.top.family).toBe('non_delegated_group_linkage');
  });

  it('gives every hypothesis a confidence, and the set sums to exactly 100 percent', () => {
    for (const state of [tinMismatchWorld, rosterLagWorld, twelveDenialWorld]) {
      for (const t of triageAll(state)) {
        let total = 0;
        for (const h of t.hypotheses) total += h.confidenceBp;
        expect(total).toBe(10_000);
      }
    }
  });

  it('only cites evidence that exists and was observable on today', () => {
    for (const state of [tinMismatchWorld, rosterLagWorld, twelveDenialWorld]) {
      const ids = new Set(state.observed.evidence.map((e) => e.id));
      for (const t of triageAll(state)) {
        for (const h of t.hypotheses) {
          for (const id of h.supportingEvidenceIds) {
            expect(ids.has(id)).toBe(true);
            const e = state.observed.evidence.find((x) => x.id === id);
            expect(e?.observedOn).toBeLessThanOrEqual(state.meta.today);
          }
        }
      }
    }
  });
});

describe('abstention is a first-class output', () => {
  it('abstains when nothing observed separates the mechanisms', () => {
    const t = triage(insufficientEvidenceWorld, 'clm_1');
    expect(t.outcome.t).toBe('abstain');
    if (t.outcome.t !== 'abstain') return;
    expect(t.outcome.reason.length).toBeGreaterThan(0);
    // An abstention carries NO confidence: there is no `top` to read a number off.
    expect('top' in t.outcome).toBe(false);
  });

  it('still offers the question that would end the abstention', () => {
    const t = triage(insufficientEvidenceWorld, 'clm_1');
    expect(t.probes.length).toBeGreaterThan(0);
    const first = t.probes[0];
    if (first === undefined) throw new Error('no probe');
    expect(first.pairsSeparated).toBeGreaterThan(0);
    expect(first.costLabel.length).toBeGreaterThan(0);
    expect(first.confirmationNote.length).toBeGreaterThan(0);
  });
});

describe('discriminating evidence', () => {
  it('only proposes a question whose answers actually differ between rivals', () => {
    const t = triage(tinMismatchWorld, 'clm_1');
    for (const p of t.probes) {
      expect(p.pairsSeparated).toBeGreaterThan(0);
      expect(p.separates.length).toBeGreaterThan(1);
    }
  });

  it('orders by rival pairs separated, then by what the answer costs', () => {
    const t = triage(twelveDenialWorld, 'clm_1');
    const probes = discriminatingProbes(t.hypotheses);
    for (let i = 1; i < probes.length; i += 1) {
      const a = probes[i - 1];
      const b = probes[i];
      if (a === undefined || b === undefined) continue;
      if (a.pairsSeparated === b.pairsSeparated) {
        expect(a.actionCost).toBeLessThanOrEqual(b.actionCost);
      } else {
        expect(a.pairsSeparated).toBeGreaterThan(b.pairsSeparated);
      }
    }
  });
});

describe('money and deadlines on a denial', () => {
  it('sums exposure with no rounding at all', () => {
    const each = triageAll(twelveDenialWorld).map((t) => t.amountAtRiskCents);
    let plain = 0;
    for (const c of each) plain += c;
    expect(totalAtRiskCents(twelveDenialWorld)).toBe(plain);
    expect(Number.isInteger(totalAtRiskCents(twelveDenialWorld))).toBe(true);
  });

  it('counts only lines the payer paid nothing on', () => {
    const claim = twelveDenialWorld.observed.claims['clm_1'];
    if (claim === undefined) throw new Error('no claim');
    expect(amountAtRiskCents(claim)).toBe(20_000);
  });

  it('puts the timely-filing deadline at date of service plus the payer window', () => {
    const claim = tinMismatchWorld.observed.claims['clm_1'];
    if (claim === undefined) throw new Error('no claim');
    const p = payer(claim.payerId);
    if (p === null) throw new Error('no payer');
    expect(timelyFilingDeadline(claim)).toBe(addDays(claim.dosDay, p.timelyFilingDays));
  });

  it('puts the appeal deadline at the remittance date plus the payer window', () => {
    const claim = tinMismatchWorld.observed.claims['clm_1'];
    if (claim === undefined || claim.adjudication === null) throw new Error('no claim');
    const p = payer(claim.payerId);
    if (p === null) throw new Error('no payer');
    expect(appealDeadline(claim)).toBe(addDays(claim.adjudication.receivedOn, p.appealDays));
  });
});
