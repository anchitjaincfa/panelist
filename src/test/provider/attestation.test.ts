/**
 * The 120-day CAQH attestation clock, pinned against the hand-calculated date in
 * `src/fixtures/expected/handcalc.ts`:
 *
 *   attested 2026-04-10 + 120 days = 2026-08-08
 *
 * and against the thing that actually matters — what a lapse DOES.
 */
import { describe, expect, it } from 'vitest';
import type { CaqhProfile } from '../../core/world';
import {
  ATTESTATION_LAPSE_CONSEQUENCES, attestationClock, providerScreenModel,
} from '../../engine/provider';
import { fromIso, toIso } from '../../engine/dates';
import {
  CAQH_ATTESTATION_DAYS, CAQH_ATTESTATION_DUE_ISO, CAQH_ATTESTED_ISO,
} from '../../fixtures/expected/handcalc';
import { CAQH_ATTESTATION_DAYS as RULEBOOK_CYCLE } from '../../data/rulebook/process';
import { providerDemoWorld } from '../../fixtures/provider/world';

function profile(attestedIso: string | null): CaqhProfile {
  return {
    caqhProviderId: '16482093',
    lastAttestedOn: attestedIso === null ? null : fromIso(attestedIso),
    completedSections: [],
    authorizedPayerIds: [],
  };
}

describe('CAQH attestation clock', () => {
  it('uses the rulebook cycle, and the rulebook agrees with the hand calculation', () => {
    expect(RULEBOOK_CYCLE.value).toBe(CAQH_ATTESTATION_DAYS);
    expect(RULEBOOK_CYCLE.value).toBe(120);
  });

  it('attested 2026-04-10 is due 2026-08-08', () => {
    const c = attestationClock(profile(CAQH_ATTESTED_ISO), fromIso(CAQH_ATTESTED_ISO));
    expect(c.dueOn).not.toBeNull();
    expect(toIso(c.dueOn ?? fromIso('1970-01-01'))).toBe(CAQH_ATTESTATION_DUE_ISO);
    expect(c.daysRemaining).toBe(120);
    expect(c.lapsed).toBe(false);
  });

  it('is valid THROUGH the due date and lapses the day after', () => {
    const due = fromIso(CAQH_ATTESTATION_DUE_ISO);
    const onDue = attestationClock(profile(CAQH_ATTESTED_ISO), due);
    expect(onDue.daysRemaining).toBe(0);
    expect(onDue.lapsed).toBe(false);

    const dayAfter = attestationClock(profile(CAQH_ATTESTED_ISO), fromIso('2026-08-09'));
    expect(dayAfter.daysRemaining).toBe(-1);
    expect(dayAfter.lapsed).toBe(true);
    expect(dayAfter.lapsedForDays).toBe(1);
  });

  it('never attested is treated as lapsed, with an unknown due date rather than day zero', () => {
    const c = attestationClock(profile(null), fromIso('2026-08-01'));
    expect(c.lastAttestedOn).toBeNull();
    expect(c.dueOn).toBeNull();
    expect(c.daysRemaining).toBeNull();
    expect(c.lapsed).toBe(true);
  });

  it('re-attesting restarts the clock from today, not from the day it was due', () => {
    const today = fromIso('2026-09-01');
    const c = attestationClock(profile(CAQH_ATTESTED_ISO), today);
    expect(toIso(c.ifAttestedTodayDue)).toBe('2026-12-30');
  });

  it('surfaces the consequence of a lapse, not only the date', () => {
    expect(ATTESTATION_LAPSE_CONSEQUENCES.length).toBeGreaterThanOrEqual(2);
    const joined = ATTESTATION_LAPSE_CONSEQUENCES.join(' ');
    expect(joined).toContain('blocks new applications');
    expect(joined).toContain('denials');
  });

  it('the demo world is seven days from a lapse and says so', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    expect(m).not.toBeNull();
    expect(m?.caqh.attestationDue.iso).toBe('2026-08-08');
    expect(m?.caqh.attestationCountdownLabel).toBe('7 days left');
    expect(m?.caqh.attestationLapsed).toBe(false);
    expect(m?.caqh.lapseConsequences.length).toBeGreaterThanOrEqual(2);
  });
});
