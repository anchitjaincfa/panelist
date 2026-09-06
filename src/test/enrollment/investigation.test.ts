/**
 * The investigation loop: identify related claims, preserve competing explanations, request
 * discriminating evidence, split, confirm (or fail to), close.
 *
 * The load-bearing assertions here are the ones about what does NOT happen: opening changes no
 * payer-side state, splitting loses no claim, and a phone call never confirms anything.
 */
import { describe, expect, it } from 'vitest';
import { canonicalStringify } from '../../core/canonical';
import type { EventId } from '../../core/ids';
import type { PanelistEvent } from '../../core/events';
import type { WorldState } from '../../core/world';
import { investigationReport, linkageCandidates, workQueue } from '../../engine/enrollment';
import { step } from '../../engine/step';
import type { EventPayload } from '../../fixtures/worlds/build';
import {
  twelveDenialWorld, twelveDenialWorldWithDocumentaryEvidence,
} from '../../fixtures/enrollment/index';

const TWELVE = [
  'clm_1', 'clm_2', 'clm_3', 'clm_4', 'clm_5', 'clm_6',
  'clm_7', 'clm_8', 'clm_9', 'clm_10', 'clm_11', 'clm_12',
] as const;

function ev(n: number, e: EventPayload): PanelistEvent {
  return { ...e, id: `ev_${String(n)}` as EventId } as PanelistEvent;
}

function openTwelve(base: WorldState): WorldState {
  return step(base, ev(1, {
    k: 'OpenInvestigation',
    investigationId: 'inv_1',
    seedClaimIds: [...TWELVE],
    title: 'Evercare denials across two associates',
  }));
}

describe('the twelve-denial case', () => {
  it('spots the twelve as one group before anyone opens anything', () => {
    const cands = linkageCandidates(twelveDenialWorld);
    expect(cands.length).toBeGreaterThan(0);
    const top = cands[0];
    if (top === undefined) throw new Error('no candidate');
    expect(top.claimIds.length).toBe(12);
    expect(top.carc).toBe('CO-B7');
    expect(top.amountAtRiskCents).toBe(240_000);
  });

  it('opens ONE investigation over all twelve', () => {
    const after = openTwelve(twelveDenialWorld);
    expect(after.rejected).toEqual([]);
    const rep = investigationReport(after, 'inv_1');
    if (rep === null) throw new Error('no report');
    expect(rep.claimCount).toBe(12);
    expect(rep.amountAtRiskCents).toBe(240_000);
    expect(rep.hypotheses.length).toBeGreaterThan(1);
  });

  it('changes NO payer-side state when it opens', () => {
    const before = twelveDenialWorld;
    const after = openTwelve(before);
    expect(canonicalStringify(after.observed)).toBe(canonicalStringify(before.observed));
    expect(canonicalStringify(after.assertions)).toBe(canonicalStringify(before.assertions));
    expect(canonicalStringify(after.budget)).toBe(canonicalStringify(before.budget));
  });

  it('reads as SUSPECTED, never as confirmed, until an operator confirms it', () => {
    const after = openTwelve(twelveDenialWorld);
    const inv = after.workspace.investigations['inv_1'];
    expect(inv?.confirmedDefect).toBeNull();
    const rep = investigationReport(after, 'inv_1');
    expect(rep?.isConfirmed).toBe(false);
    expect(rep?.defectLabel.toLowerCase()).toContain('suspected');
    expect(rep?.defectLabel.toLowerCase()).not.toContain('confirmed shared');
  });

  it('keeps the rival explanations alive rather than collapsing to one', () => {
    const rep = investigationReport(openTwelve(twelveDenialWorld), 'inv_1');
    if (rep === null) throw new Error('no report');
    const live = rep.hypotheses.filter((h) => !h.dismissed);
    expect(live.length).toBeGreaterThanOrEqual(3);
    expect(rep.probes.length).toBeGreaterThan(0);
  });

  it('collapses twelve appeal-shaped work items into one investigation item', () => {
    const before = workQueue(twelveDenialWorld).filter((w) => w.kind === 'triage_denial');
    const after = workQueue(openTwelve(twelveDenialWorld))
      .filter((w) => w.kind === 'triage_denial');
    expect(before.length).toBe(12);
    expect(after.length).toBe(0);
  });
});

describe('splitting preserves claim membership exactly', () => {
  it('loses no claim and duplicates none', () => {
    const opened = openTwelve(twelveDenialWorld);
    const split = step(opened, ev(2, {
      k: 'SplitInvestigation',
      investigationId: 'inv_1',
      newInvestigationId: 'inv_2',
      claimIds: ['clm_7', 'clm_8', 'clm_9', 'clm_10', 'clm_11', 'clm_12'],
      title: 'Second associate only',
    }));
    expect(split.rejected).toEqual([]);
    const a = split.workspace.investigations['inv_1'];
    const b = split.workspace.investigations['inv_2'];
    if (a === undefined || b === undefined) throw new Error('split lost an investigation');
    const union = [...a.claimIds, ...b.claimIds].slice().sort();
    expect(union).toEqual([...TWELVE].slice().sort());
    expect(new Set(union).size).toBe(12);
    for (const id of a.claimIds) expect(b.claimIds).not.toContain(id);
    expect(b.splitFromInvestigationId).toBe('inv_1');
  });

  it('refuses a split that moves every claim, which is a rename', () => {
    const opened = openTwelve(twelveDenialWorld);
    const bad = step(opened, ev(2, {
      k: 'SplitInvestigation',
      investigationId: 'inv_1',
      newInvestigationId: 'inv_2',
      claimIds: [...TWELVE],
      title: 'Everything',
    }));
    expect(bad.rejected.length).toBe(1);
    expect(bad.rejected[0]?.code).toBe('BAD_PAYLOAD');
    expect(bad.workspace.investigations['inv_2']).toBeUndefined();
  });

  it('merges back without losing or duplicating a claim', () => {
    const opened = openTwelve(twelveDenialWorld);
    const split = step(opened, ev(2, {
      k: 'SplitInvestigation',
      investigationId: 'inv_1',
      newInvestigationId: 'inv_2',
      claimIds: ['clm_7', 'clm_8'],
      title: 'Two of them',
    }));
    const merged = step(split, ev(3, {
      k: 'MergeInvestigations', investigationId: 'inv_1', mergedInvestigationId: 'inv_2',
    }));
    const a = merged.workspace.investigations['inv_1'];
    expect(a?.claimIds.slice().sort()).toEqual([...TWELVE].slice().sort());
    expect(merged.workspace.investigations['inv_2']?.mergedIntoInvestigationId).toBe('inv_1');
  });
});

describe('confirmation is an operator act with a real bar', () => {
  function topHypothesisId(state: WorldState): string {
    const rep = investigationReport(state, 'inv_1');
    const h = rep?.hypotheses[0];
    if (h === undefined) throw new Error('no hypothesis');
    return h.hypothesisId;
  }

  it('REFUSES to confirm on a representative call alone', () => {
    const opened = openTwelve(twelveDenialWorld);
    const id = topHypothesisId(opened);
    const after = step(opened, ev(2, {
      k: 'ConfirmSharedDefect',
      investigationId: 'inv_1',
      hypothesisId: id as `hyp_${string}`,
      confirmingEvidenceIds: ['evd_1'],
    }));
    expect(after.rejected.length).toBe(1);
    expect(after.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
    expect(after.workspace.investigations['inv_1']?.confirmedDefect).toBeNull();
    expect(investigationReport(after, 'inv_1')?.isConfirmed).toBe(false);
  });

  it('accepts a documentary answer from the payer own writing', () => {
    const opened = openTwelve(twelveDenialWorldWithDocumentaryEvidence);
    const id = topHypothesisId(opened);
    const after = step(opened, ev(2, {
      k: 'ConfirmSharedDefect',
      investigationId: 'inv_1',
      hypothesisId: id as `hyp_${string}`,
      confirmingEvidenceIds: ['evd_2'],
    }));
    expect(after.rejected).toEqual([]);
    const rep = investigationReport(after, 'inv_1');
    expect(rep?.isConfirmed).toBe(true);
    expect(rep?.defectLabel.toLowerCase()).toContain('confirmed');
  });

  it('refuses to close as corrected while the defect is only suspected', () => {
    const opened = openTwelve(twelveDenialWorld);
    const after = step(opened, ev(2, {
      k: 'CloseInvestigation',
      investigationId: 'inv_1',
      resolution: 'corrected',
      note: 'done',
    }));
    expect(after.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
    expect(after.workspace.investigations['inv_1']?.closedOn).toBeNull();
  });

  it('closes for insufficient evidence without asserting anything', () => {
    const opened = openTwelve(twelveDenialWorld);
    const after = step(opened, ev(2, {
      k: 'CloseInvestigation',
      investigationId: 'inv_1',
      resolution: 'insufficient_evidence',
      note: 'ran out of budget',
    }));
    expect(after.rejected).toEqual([]);
    expect(after.workspace.investigations['inv_1']?.resolution).toBe('insufficient_evidence');
    expect(after.workspace.investigations['inv_1']?.confirmedDefect).toBeNull();
  });
});

describe('ruling an explanation out is recorded, not inferred', () => {
  it('needs a reason and only accepts a hypothesis the reasoner actually produced', () => {
    const opened = openTwelve(twelveDenialWorld);
    const rep = investigationReport(opened, 'inv_1');
    const live = rep?.hypotheses[1];
    if (live === undefined) throw new Error('need two hypotheses');

    const bogus = step(opened, ev(2, {
      k: 'DismissHypothesis',
      investigationId: 'inv_1',
      hypothesisId: 'hyp_not_a_real_one',
      reason: 'because',
    }));
    expect(bogus.rejected[0]?.code).toBe('UNKNOWN_ENTITY');

    const noReason = step(opened, ev(2, {
      k: 'DismissHypothesis',
      investigationId: 'inv_1',
      hypothesisId: live.hypothesisId,
      reason: '   ',
    }));
    expect(noReason.rejected[0]?.code).toBe('BAD_PAYLOAD');

    const good = step(opened, ev(2, {
      k: 'DismissHypothesis',
      investigationId: 'inv_1',
      hypothesisId: live.hypothesisId,
      reason: 'The welcome letter settles the effective date.',
    }));
    expect(good.rejected).toEqual([]);
    const after = investigationReport(good, 'inv_1');
    expect(after?.hypotheses.find((h) => h.hypothesisId === live.hypothesisId)?.dismissed)
      .toBe(true);
  });
});
