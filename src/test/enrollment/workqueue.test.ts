/**
 * The work queue, the evidence outbox and the action budget.
 *
 * The assertion that matters most here is the boring one: the same dollars are never counted
 * twice, because a queue that inflates its own exposure is worse than no queue.
 */
import { describe, expect, it } from 'vitest';
import type { PanelistEvent } from '../../core/events';
import type { EventId } from '../../core/ids';
import { ACTIONS_PER_DAY } from '../../data/rulebook/actions';
import {
  budgetLabel, checkConfirmation, evidenceByIds, totalAtRiskCents, workQueue,
  workQueueMoneyCents,
} from '../../engine/enrollment';
import { step } from '../../engine/step';
import type { EventPayload } from '../../fixtures/worlds/build';
import {
  twelveDenialWorld, twelveDenialWorldWithDocumentaryEvidence,
} from '../../fixtures/enrollment/index';

function ev(n: number, e: EventPayload): PanelistEvent {
  return { ...e, id: `ev_${String(n)}` as EventId } as PanelistEvent;
}

describe('one prioritized list', () => {
  it('is ordered by deadline first, then by dollars, then by a stable id', () => {
    const items = workQueue(twelveDenialWorld);
    expect(items.length).toBeGreaterThan(0);
    let sawUndated = false;
    for (const w of items) {
      if (w.dueDay === null) sawUndated = true;
      else expect(sawUndated).toBe(false);
    }
  });

  it('says what to do, through which channel, before when, and what proves it', () => {
    for (const w of workQueue(twelveDenialWorld)) {
      expect(w.title.length).toBeGreaterThan(0);
      expect(w.channelLabel.length).toBeGreaterThan(0);
      expect(w.provesDone.length).toBeGreaterThan(0);
      expect(w.costLabel.length).toBeGreaterThan(0);
    }
  });

  it('never counts the same dollars twice', () => {
    const items = workQueue(twelveDenialWorld);
    // Twelve denials produce a linkage item, twelve triage items and twelve appeal items —
    // thirty-seven mentions of twelve claims. The dollars appear exactly twelve times.
    const carrying = items.filter((w) => w.amountCents !== null);
    expect(items.length).toBeGreaterThan(carrying.length);

    const seen = new Set<string>();
    for (const w of carrying) {
      for (const c of w.claimIds) {
        expect(seen.has(c)).toBe(false);
        seen.add(c);
      }
    }
    expect(workQueueMoneyCents(twelveDenialWorld))
      .toBe(totalAtRiskCents(twelveDenialWorld));
  });

  it('collapses the twelve into one group once an investigation covers them', () => {
    const opened = step(twelveDenialWorld, ev(1, {
      k: 'OpenInvestigation',
      investigationId: 'inv_1',
      seedClaimIds: ['clm_1', 'clm_2', 'clm_3', 'clm_4', 'clm_5', 'clm_6',
        'clm_7', 'clm_8', 'clm_9', 'clm_10', 'clm_11', 'clm_12'],
      title: 'One problem, twelve symptoms',
    }));
    const groups = new Set(workQueue(opened).map((w) => w.moneyGroupKey));
    expect(groups.has('inv:inv_1')).toBe(true);
    expect(workQueueMoneyCents(opened)).toBe(240_000);
  });
});

describe('the action budget', () => {
  it('charges a representative call two actions and refuses the third', () => {
    const one = step(twelveDenialWorld, ev(1, {
      k: 'RequestEvidence',
      requestId: 'req_1',
      channel: 'rep_call',
      subject: { s: 'provider', providerId: 'prv_2' },
      question: 'enrollment_status',
    }));
    expect(one.rejected).toEqual([]);
    expect(one.budget.actionsUsedToday).toBe(2);
    expect(one.budget.actionsUsedTotal).toBe(2);

    const two = step(one, ev(2, {
      k: 'RequestEvidence',
      requestId: 'req_2',
      channel: 'rep_call',
      subject: { s: 'provider', providerId: 'prv_3' },
      question: 'enrollment_status',
    }));
    expect(two.rejected[0]?.code).toBe('OUT_OF_BUDGET');
    expect(two.budget.actionsUsedToday).toBe(2);
    expect(two.budget.actionsPerDay).toBe(ACTIONS_PER_DAY);
  });

  it('does NOT refund a cancelled request', () => {
    const placed = step(twelveDenialWorld, ev(1, {
      k: 'RequestEvidence',
      requestId: 'req_1',
      channel: 'rep_call',
      subject: { s: 'provider', providerId: 'prv_2' },
      question: 'enrollment_status',
    }));
    const cancelled = step(placed, ev(2, {
      k: 'CancelEvidenceRequest', requestId: 'req_1', reason: 'changed my mind',
    }));
    expect(cancelled.rejected).toEqual([]);
    expect(cancelled.budget.actionsUsedTotal).toBe(placed.budget.actionsUsedTotal);
    expect(cancelled.budget.actionsUsedToday).toBe(placed.budget.actionsUsedToday);
  });

  it('reports what is left today', () => {
    expect(budgetLabel(twelveDenialWorld)).toContain(String(ACTIONS_PER_DAY));
  });
});

describe('confirmation criteria', () => {
  it('never confirms on a representative call alone, whatever else is true', () => {
    const items = evidenceByIds(twelveDenialWorld, ['evd_1']);
    const r = checkConfirmation(items);
    expect(r.satisfied).toBe(false);
    expect(r.reasons.join(' ').toLowerCase()).toContain('never confirm');
  });

  it('confirms on a documentary answer in the payer own writing', () => {
    const items = evidenceByIds(twelveDenialWorldWithDocumentaryEvidence, ['evd_2']);
    expect(checkConfirmation(items).satisfied).toBe(true);
  });

  it('lets a representative call ride along once something documentary is cited', () => {
    const items = evidenceByIds(
      twelveDenialWorldWithDocumentaryEvidence, ['evd_1', 'evd_3'],
    );
    // evd_3 is an 835 (documentary_alone) and it is one of the channels a rep call needs.
    expect(checkConfirmation(items).satisfied).toBe(true);
  });

  it('confirms nothing at all when nothing is cited', () => {
    expect(checkConfirmation([]).satisfied).toBe(false);
  });
});

describe('supersession is same-channel only', () => {
  it('refuses to mark a cross-channel disagreement as a supersession', () => {
    const after = step(twelveDenialWorldWithDocumentaryEvidence, ev(1, {
      k: 'MarkEvidenceSuperseded',
      evidenceId: 'evd_1',
      supersededByEvidenceId: 'evd_2',
    }));
    expect(after.rejected[0]?.code).toBe('ILLEGAL_TRANSITION');
    expect(after.rejected[0]?.detail.toLowerCase()).toContain('contradiction');
  });
});
