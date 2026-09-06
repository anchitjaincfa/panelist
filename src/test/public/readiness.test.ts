/**
 * The free readiness check.
 *
 * The property that matters most here is the one a checklist product usually gets wrong: an
 * UNANSWERED requirement is not a pass and not a fail. It stays unknown, and it says so.
 */
import { describe, expect, it } from 'vitest';
import type { AssumptionValue } from '@/core/events';
import { evaluateReadiness, readinessAdoptionNote } from '@/engine/public';
import {
  applicableRequirements, READINESS_REQUIREMENTS, readinessHeadline, verdictFor,
} from '@/data/rulebook/public';
import { readinessCheckFor, readinessAdoptionSpec } from '@/view/public';

const yes: AssumptionValue = { t: 'bool', b: true };
const no: AssumptionValue = { t: 'bool', b: false };
const lcsw: AssumptionValue = { t: 'text', s: 'LCSW' };
const pmhnp: AssumptionValue = { t: 'text', s: 'PMHNP' };
const ownEin: AssumptionValue = { t: 'text', s: 'own_ein' };

function allYes(licence: AssumptionValue): Record<string, AssumptionValue> {
  const out: Record<string, AssumptionValue> = {};
  for (const r of READINESS_REQUIREMENTS) {
    out[r.key] = r.kind === 'bool' ? yes : (r.key === 'licenseType' ? licence : ownEin);
  }
  return out;
}

describe('readiness verdicts', () => {
  it('an unanswered requirement is unknown, never a pass and never a fail', () => {
    const outcome = evaluateReadiness({});
    expect(outcome.unanswered.length).toBe(outcome.lines.length);
    expect(outcome.blockers.length).toBe(0);
    expect(outcome.complete).toBe(false);
    for (const line of outcome.lines) expect(line.verdict).toBe('unknown');
  });

  it('never asks a non-prescriber for a DEA registration', () => {
    const nonPrescriber = applicableRequirements({ licenseType: lcsw });
    expect(nonPrescriber.some((r) => r.key === 'deaRegistration')).toBe(false);
    const prescriber = applicableRequirements({ licenseType: pmhnp });
    expect(prescriber.some((r) => r.key === 'deaRegistration')).toBe(true);
  });

  it('does not count a DEA registration against a licence that never needed one', () => {
    const outcome = evaluateReadiness(allYes(lcsw));
    expect(outcome.blockers.length).toBe(0);
    expect(outcome.cautions.length).toBe(0);
    expect(outcome.complete).toBe(true);
    expect(outcome.lines.some((l) => l.key === 'deaRegistration')).toBe(false);
  });

  it('an unmet blocker is reported as a blocker and nothing else is invented', () => {
    const answers = { ...allYes(lcsw), individualNpi: no };
    const outcome = evaluateReadiness(answers);
    expect(outcome.blockers.map((b) => b.key)).toEqual(['individualNpi']);
    expect(outcome.headline).toBe('One requirement will stop the packet at intake.');
    expect(outcome.nextSteps[0]).toContain('NPPES');
  });

  it('separates a blocker from a caution', () => {
    const answers = { ...allYes(lcsw), caqhAttestation: no };
    const outcome = evaluateReadiness(answers);
    expect(outcome.blockers.length).toBe(0);
    expect(outcome.cautions.map((c) => c.key)).toEqual(['caqhAttestation']);
    expect(outcome.headline).toContain('stall silently');
  });

  it('a platform tax ID is context, not a failure', () => {
    const answers = { ...allYes(lcsw), contractingTin: { t: 'text', s: 'platform_tin' } as const };
    const outcome = evaluateReadiness(answers);
    expect(outcome.blockers.length).toBe(0);
    expect(outcome.cautions.length).toBe(0);
    const line = outcome.lines.find((l) => l.key === 'contractingTin');
    expect(line?.verdict).toBe('unmet');
    expect(line?.weight).toBe('context');
  });

  it('every requirement carries a citation with a source and a verification date', () => {
    for (const r of READINESS_REQUIREMENTS) {
      expect(r.citation.source.length).toBeGreaterThan(0);
      expect(r.citation.lastVerified.length).toBe(10);
      expect(r.satisfiedBy.length).toBeGreaterThan(0);
    }
  });

  it('the headline is one implementation, shared by engine and view', () => {
    const answers = { ...allYes(lcsw), individualNpi: no, caqhAttestation: no };
    const engine = evaluateReadiness(answers);
    const view = readinessCheckFor(answers);
    expect(view.result?.headline).toBe(engine.headline);
    expect(view.result?.headline).toBe(
      readinessHeadline({
        blockers: engine.blockers.length,
        cautions: engine.cautions.length,
        unanswered: engine.unanswered.length,
        met: engine.lines.filter((l) => l.verdict === 'met').length,
        total: engine.lines.length,
      }),
    );
  });

  it('engine and view apply the same verdict to the same answer', () => {
    const answers = { ...allYes(pmhnp), malpractice: no, workHistory: no };
    const engine = evaluateReadiness(answers);
    const view = readinessCheckFor(answers);
    expect(view.questions.length).toBe(engine.lines.length);
    for (const q of view.questions) {
      const line = engine.lines.find((l) => l.key === q.questionKey);
      expect(line?.verdict).toBe(q.verdict);
      expect(line?.message).toBe(q.message);
    }
  });

  it('verdictFor is total over every requirement and every answer shape', () => {
    for (const r of READINESS_REQUIREMENTS) {
      expect(verdictFor(r, null)).toBe('unknown');
      expect(verdictFor(r, 'nonsense-answer')).toBe('unmet');
    }
  });
});

describe('carrying a result into the sandbox', () => {
  it('produces one action per answered question and nothing for the rest', () => {
    const spec = readinessAdoptionSpec({ individualNpi: yes, licenseType: lcsw }, 101);
    expect(spec.events.length).toBe(2);
    expect(spec.events.every((e) => e.k === 'SetReadinessAnswer')).toBe(true);
    expect(spec.seed).toBe(101);
  });

  it('the adoption note records the answers as statements, never as facts', () => {
    const note = readinessAdoptionNote({ ...allYes(lcsw), individualNpi: no });
    expect(note).toContain('Blocking: individualNpi');
    expect(note).toContain('not verified facts');
  });

  it('an empty answer set produces no actions rather than a default world', () => {
    expect(readinessAdoptionSpec({}, 1).events.length).toBe(0);
  });
});
