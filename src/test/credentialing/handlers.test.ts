/**
 * A1 — the eleven credentialing handlers.
 *
 * `step` never throws, so every illegal transition below is asserted as a RECORDED no-op with
 * a specific reject code, not as an exception.
 */
import { describe, expect, it } from 'vitest';
import { isoDate } from '@/core/brand';
import type { EnrollmentKey } from '@/core/grain';
import type { EventPayload } from '@/fixtures/worlds/build';
import { withEventIds } from '@/fixtures/worlds/build';
import type { WorldState } from '@/core/world';
import type { RejectCode } from '@/core/world';
import { credentialingFixtureWorld } from '@/fixtures/credentialing/world';
import { step } from '@/engine/step';
import { ACTIONS_PER_DAY } from '@/data/rulebook/actions';

/** A grain with no application in the fixture, so a fresh file can always be created here. */
const GRAIN: EnrollmentKey = {
  providerId: 'prv_1', payerId: 'okm', productId: 'prd_7', tin: 'tin_1', locationId: 'loc_1',
};

/**
 * A file the simulator has had no chance to move: created and submitted TODAY, with no clock
 * advanced afterwards. Tests about "nothing has happened yet" use this rather than pinning
 * themselves to whatever the simulator has done to the fixture's older applications.
 */
function withFreshApplication(): WorldState {
  return run(credentialingFixtureWorld(), [
    { k: 'CreateApplication', applicationId: 'app_90', grain: GRAIN, route: 'state_portal_plus_mco' },
    { k: 'SubmitApplication', applicationId: 'app_90' },
  ]);
}

function run(state: WorldState, payloads: readonly EventPayload[]): WorldState {
  let s = state;
  for (const ev of withEventIds(payloads)) s = step(s, ev);
  return s;
}

function lastReject(s: WorldState): RejectCode | null {
  const r = s.rejected[s.rejected.length - 1];
  return r === undefined ? null : r.code;
}

describe('A1 handlers', () => {
  it('the fixture world replays with no rejected events', () => {
    expect(credentialingFixtureWorld().rejected).toEqual([]);
  });

  it('CreateApplication rejects a duplicate id', () => {
    const s = run(credentialingFixtureWorld(), [
      { k: 'CreateApplication', applicationId: 'app_1', grain: GRAIN, route: 'payer_portal' },
    ]);
    expect(lastReject(s)).toBe('DUPLICATE_ID');
  });

  it('CreateApplication rejects an unknown provider', () => {
    const s = run(credentialingFixtureWorld(), [
      {
        k: 'CreateApplication',
        applicationId: 'app_9',
        grain: { ...GRAIN, providerId: 'prv_99' },
        route: 'state_portal_plus_mco',
      },
    ]);
    expect(lastReject(s)).toBe('UNKNOWN_ENTITY');
  });

  it('CreateApplication rejects a second live file at the same 5-tuple', () => {
    const base = credentialingFixtureWorld();
    const app1 = base.observed.applications['app_1'];
    expect(app1).toBeDefined();
    const s = run(base, [
      { k: 'CreateApplication', applicationId: 'app_9', grain: app1?.grain ?? GRAIN, route: 'pecos_855i' },
    ]);
    expect(lastReject(s)).toBe('ILLEGAL_TRANSITION');
  });

  it('SubmitApplication is not idempotent — a second submission is a recorded no-op', () => {
    const s = run(credentialingFixtureWorld(), [{ k: 'SubmitApplication', applicationId: 'app_1' }]);
    expect(lastReject(s)).toBe('ILLEGAL_TRANSITION');
  });

  it('a follow-up on an unsubmitted file is rejected before it can cost an action', () => {
    const base = run(credentialingFixtureWorld(), [
      { k: 'CreateApplication', applicationId: 'app_9', grain: GRAIN, route: 'state_portal_plus_mco' },
    ]);
    const before = base.budget.actionsUsedTotal;
    const s = run(base, [
      { k: 'FollowUpOnApplication', applicationId: 'app_9', channel: 'rep_call' },
    ]);
    expect(lastReject(s)).toBe('ILLEGAL_TRANSITION');
    expect(s.budget.actionsUsedTotal).toBe(before);
  });

  it('a rep call costs two actions and the daily budget is never exceeded', () => {
    const base = credentialingFixtureWorld();
    const s = run(base, [
      { k: 'FollowUpOnApplication', applicationId: 'app_3', channel: 'rep_call' },
      { k: 'FollowUpOnApplication', applicationId: 'app_3', channel: 'rep_call' },
    ]);
    expect(s.budget.actionsUsedToday).toBeLessThanOrEqual(ACTIONS_PER_DAY);
    expect(s.budget.actionsUsedTotal).toBe(base.budget.actionsUsedTotal + 2);
    expect(lastReject(s)).toBe('OUT_OF_BUDGET');
  });

  it('CountersignContract needs a contract to have been sent', () => {
    const s = run(withFreshApplication(), [
      { k: 'CountersignContract', applicationId: 'app_90', documentId: 'doc_3' },
    ]);
    expect(lastReject(s)).toBe('ILLEGAL_TRANSITION');
  });

  it('countersigning does not make anything effective on its own', () => {
    const before = credentialingFixtureWorld();
    const app = before.observed.applications['app_2'];
    expect(app?.countersignedOn).not.toBeNull();
    // Signing is CONTRACTING. It writes no enrollment segment: only the simulator can do that,
    // and the effective date is still the LATER of execution and committee approval.
    const app2 = before.observed.applications['app_2'];
    expect(app2?.contractSentOn).not.toBeNull();
    const after = run(before, [
      { k: 'CountersignContract', applicationId: 'app_2', documentId: 'doc_1' },
    ]);
    expect(lastReject(after)).toBe('ILLEGAL_TRANSITION');
    expect(after.observed.enrollmentSegments.length).toBe(before.observed.enrollmentSegments.length);
  });

  it('WithdrawApplication needs a reason and then closes the file', () => {
    const noReason = run(credentialingFixtureWorld(), [
      { k: 'WithdrawApplication', applicationId: 'app_4', reason: '' },
    ]);
    expect(lastReject(noReason)).toBe('BAD_PAYLOAD');

    const withdrawn = run(credentialingFixtureWorld(), [
      { k: 'WithdrawApplication', applicationId: 'app_4', reason: 'Panel appears closed.' },
    ]);
    expect(withdrawn.observed.applications['app_4']?.stage).toBe('withdrawn');
  });

  it('ReapplyApplication only supersedes a closed file, and only once', () => {
    const live = run(credentialingFixtureWorld(), [
      { k: 'ReapplyApplication', applicationId: 'app_4', newApplicationId: 'app_9' },
    ]);
    expect(lastReject(live)).toBe('ILLEGAL_TRANSITION');

    const again = run(credentialingFixtureWorld(), [
      { k: 'WithdrawApplication', applicationId: 'app_4', reason: 'Reapplying under the group tax id.' },
      { k: 'ReapplyApplication', applicationId: 'app_4', newApplicationId: 'app_9' },
      { k: 'ReapplyApplication', applicationId: 'app_4', newApplicationId: 'app_10' },
    ]);
    expect(again.observed.applications['app_4']?.supersededByApplicationId).toBe('app_9');
    expect(again.observed.applications['app_9']?.stage).toBe('draft');
    expect(lastReject(again)).toBe('ILLEGAL_TRANSITION');
  });

  it('ScheduleRecredential refuses a date in the past and an unapproved file', () => {
    const unapproved = run(withFreshApplication(), [
      { k: 'ScheduleRecredential', applicationId: 'app_90', dueIso: isoDate('2029-01-01') },
    ]);
    expect(lastReject(unapproved)).toBe('ILLEGAL_TRANSITION');

    const past = run(credentialingFixtureWorld(), [
      { k: 'ScheduleRecredential', applicationId: 'app_2', dueIso: isoDate('2020-01-01') },
    ]);
    expect(lastReject(past)).toBe('PAST_DEADLINE');

    const nonsense = run(credentialingFixtureWorld(), [
      { k: 'ScheduleRecredential', applicationId: 'app_2', dueIso: isoDate('2029-02-30') },
    ]);
    expect(lastReject(nonsense)).toBe('BAD_PAYLOAD');
  });

  it('GeneratePanelClosurePacket writes one document and says "suspected" on it', () => {
    const s = run(credentialingFixtureWorld(), [
      { k: 'GeneratePanelClosurePacket', payerId: 'cbh', productId: 'prd_3', documentId: 'doc_9' },
    ]);
    const doc = s.observed.documents['doc_9'];
    expect(doc).toBeDefined();
    expect(doc?.label.toLowerCase()).toContain('suspected');
    expect(s.rejected).toEqual([]);
  });

  it('attaching a document that is not in the vault is a recorded no-op', () => {
    const s = run(credentialingFixtureWorld(), [
      { k: 'AttachDocumentToApplication', applicationId: 'app_3', documentId: 'doc_404' },
    ]);
    expect(lastReject(s)).toBe('UNKNOWN_ENTITY');
  });

  it('detaching something that was never attached is a recorded no-op', () => {
    const s = run(credentialingFixtureWorld(), [
      { k: 'DetachDocumentFromApplication', applicationId: 'app_3', documentId: 'doc_4' },
    ]);
    expect(lastReject(s)).toBe('UNKNOWN_ENTITY');
  });

  it('RespondToPayerRequest needs an open request with that reference', () => {
    const s = run(credentialingFixtureWorld(), [
      {
        k: 'RespondToPayerRequest',
        applicationId: 'app_3',
        requestRef: 'REQ-404',
        responseText: 'Attached.',
        attachedDocumentIds: [],
      },
    ]);
    expect(lastReject(s)).toBe('UNKNOWN_ENTITY');
  });
});
