/**
 * THE BLINDNESS MEMBRANE. `observe()` must be PARTIAL, CONTRADICTORY, LAGGY and COSTLY, and it
 * must leak nothing about the cause.
 *
 * The fingerprint checks are the important half. A generator that quietly stamps a cause into
 * an id, an ordering, an array length or a debug field lets a reasoner score well while
 * passing a naive citation check — which is a worse outcome than an engine that simply cannot
 * do the task.
 */
import { describe, expect, it } from 'vitest';
import { epochDay } from '../../core/brand';
import { subjectKey } from '../../core/events';
import type { Evidence } from '../../core/world';
import { EVIDENCE_CHANNELS } from '../../core/events';
import { answerFor } from '../../sim/internal/causal/answers';
import { deriveTruth } from '../../sim/internal/causal/truth';
import { driveThrough } from '../../sim/internal/world/driver';
import type { SimIntent } from '../../sim/types';
import { sealedSample, START_DAY } from './harness';

const SAMPLE = sealedSample();

const ALL_EVIDENCE: readonly Evidence[] = SAMPLE.flatMap((w) => w.evidence);

/** A world where the operator paid for a spread of targeted questions. */
function askedWorld(seed: number, n: number): readonly Evidence[] {
  const pending: SimIntent[] = [];
  const questions = ['enrollment_status', 'effective_date', 'roster_load_status',
    'delegation_status', 'panel_status', 'application_status'] as const;
  for (let i = 0; i < n; i += 1) {
    const q = questions[i % questions.length] ?? 'enrollment_status';
    pending.push({
      i: 'evidence_request',
      requestId: `req_${String(i + 1)}`,
      channel: i % 3 === 0 ? 'rep_call' : i % 3 === 1 ? 'payer_portal' : 'fax',
      subjectKey: subjectKey({ s: 'payer', payerId: 'nbh' }),
      question: q,
      placedOn: epochDay(START_DAY + 5 + (i % 40)),
    });
  }
  const obs = driveThrough(
    { seed, scenarioId: 'sealed', startDay: START_DAY, pending },
    epochDay(START_DAY + 200),
  );
  const out: Evidence[] = [];
  for (const o of obs) if (o.o === 'evidence') out.push(o.evidence);
  return out;
}

describe('partial', () => {
  it('status is frequently simply unknown', () => {
    const asked = askedWorld(900_007, 120);
    const unknowns = asked.filter((e) => {
      const c = e.content;
      return (c.c === 'enrollment_state' && c.state === 'unknown')
        || (c.c === 'effective_date' && c.dateIso === 'unknown')
        || (c.c === 'panel_state' && c.panel === 'unknown')
        || (c.c === 'delegation' && c.delegated === 'unknown')
        || (c.c === 'roster_load' && c.loadedOnIso === 'unknown')
        || (c.c === 'application_stage' && c.stage === 'unknown');
    }).length;
    expect(unknowns).toBeGreaterThan(0);
  });

  it('no_information is a real outcome — a paid action that returned nothing', () => {
    let seen = 0;
    for (let s = 0; s < 40; s += 1) {
      for (const e of askedWorld(900_100 + s, 40)) {
        if (e.content.c === 'no_information') seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('costly, with no refund', () => {
  it('a rep call costs two actions even when it comes back with nothing', () => {
    let checked = 0;
    for (let s = 0; s < 40; s += 1) {
      for (const e of askedWorld(900_200 + s, 40)) {
        if (e.source.channel !== 'rep_call') continue;
        expect(e.cost.actions).toBe(2);
        if (e.content.c === 'no_information') checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('a rep call can suggest but never confirm', () => {
    for (const e of askedWorld(900_009, 60)) {
      if (e.source.channel !== 'rep_call') continue;
      expect(e.confirmation.criterion).toBe('never_confirming');
    }
  });

  it('every channel prior comes from the single rulebook table', () => {
    for (const e of ALL_EVIDENCE) {
      expect(EVIDENCE_CHANNELS).toContain(e.source.channel);
      expect(e.source.priorCorrectBp).toBeGreaterThan(0);
      expect(e.source.priorCorrectBp).toBeLessThanOrEqual(10_000);
    }
  });
});

describe('wrong roughly three times in ten', () => {
  it('the representative error rate matches the published 30%', () => {
    let answered = 0;
    let wrong = 0;
    for (let s = 0; s < 300; s += 1) {
      const t = deriveTruth(900_000 + s, 'sealed', START_DAY);
      for (let r = 0; r < 32; r += 1) {
        const a = answerFor(t, 'rep_call', 'enrollment_status', `req_${String(r + 1)}`,
          epochDay(START_DAY + 30));
        if (a.content.c === 'no_information') continue;
        answered += 1;
        if (a.isWrong) wrong += 1;
      }
    }
    const pct = (wrong * 100) / answered;
    expect(pct).toBeGreaterThan(20);
    expect(pct).toBeLessThan(40);
  });
});

describe('laggy', () => {
  it('issuedOn may PRECEDE observedOn — that gap is the roster-load story', () => {
    const lagged = ALL_EVIDENCE.filter((e) => e.issuedOn !== null && e.source.channel === 'welcome_letter');
    expect(lagged.length).toBeGreaterThan(0);
  });

  it('the roster load is invisible: no observation ever states the true load day', () => {
    for (const w of SAMPLE) {
      const d = w.truth.trueRosterLoadDay;
      if (d === null) continue;
      for (const e of w.evidence) {
        if (e.content.c !== 'roster_load') continue;
        expect(e.content.loadedOnIso).toBe('unknown');
      }
    }
  });
});

describe('contradictory, and never auto-resolved', () => {
  it('the letter and the fax disagree, and both are recorded', () => {
    const withContradictions = SAMPLE.filter(
      (w) => w.observations.some((o) => o.o === 'contradiction'),
    );
    expect(withContradictions.length).toBeGreaterThan(0);
    for (const w of withContradictions) {
      for (const o of w.observations) {
        if (o.o !== 'contradiction') continue;
        expect(o.contradiction.resolvedOn).toBeNull();
        expect(o.contradiction.keptEvidenceId).toBeNull();
        expect(o.contradiction.evidenceIds.length).toBe(2);
      }
    }
  });
});

describe('no fingerprints', () => {
  /**
   * Words that could only have come from the causal model. Public vocabulary that happens to
   * overlap a cause name — `enrollment`, `delegation`, `status` — is deliberately NOT here:
   * those are question and channel names an operator sees on a portal every day.
   */
  const CAUSE_TOKENS = [
    'unmodeled', 'mismatch', 'recred', 'attestation', 'carve', 'lapse',
    'conjunctive', 'truth', 'cause', 'family', 'collision', 'secondary',
  ];

  it('an evidence object carries exactly the frozen fields — no _debug, no sourceRuleId', () => {
    const expected = [
      'assertedEffectiveDate', 'assertedTermDate', 'confirmation', 'content', 'contradictionIds',
      'cost', 'id', 'issuedOn', 'observedOn', 'ord', 'question', 'source', 'subject',
      'supersededBy', 'supersedes', 'supersessionBasis',
    ];
    for (const e of ALL_EVIDENCE.slice(0, 200)) {
      expect(Object.keys(e).slice().sort()).toEqual(expected);
      expect(Object.keys(e.source).slice().sort())
        .toEqual(['channel', 'isDocumentary', 'locator', 'priorCorrectBp', 'requestId']);
    }
  });

  it('no id or locator carries a word that could only have come from the causal model', () => {
    for (const e of ALL_EVIDENCE) {
      const haystack = `${e.id}|${e.source.locator}`.toLowerCase();
      for (const token of CAUSE_TOKENS) {
        expect(`${e.id}:${token}:${String(haystack.includes(token))}`)
          .toBe(`${e.id}:${token}:false`);
      }
    }
  });

  it('a locator is a pure function of (channel, question, day) and of nothing else', () => {
    for (const e of ALL_EVIDENCE) {
      expect(e.source.locator)
        .toBe(`${e.source.channel}/${e.question}/${String(e.observedOn)}`);
    }
  });

  it('every day is an INTEGER day — there is no sub-day timestamp anywhere', () => {
    for (const e of ALL_EVIDENCE) {
      expect(Number.isInteger(e.observedOn)).toBe(true);
      if (e.issuedOn !== null) expect(/^\d{4}-\d{2}-\d{2}$/.test(e.issuedOn)).toBe(true);
      if (e.assertedEffectiveDate !== null) {
        expect(/^\d{4}-\d{2}-\d{2}$/.test(e.assertedEffectiveDate)).toBe(true);
      }
    }
  });

  it('the id space is positional, so it cannot encode a cause', () => {
    for (const e of ALL_EVIDENCE) expect(/^evd_\d+$/.test(e.id)).toBe(true);
  });

  it('ordering is [observedOn, channelRank, id] and never cause-dependent', () => {
    for (const w of SAMPLE) {
      let prev: readonly [number, number, string] | null = null;
      for (const e of w.evidence) {
        if (prev !== null) {
          const a = `${String(prev[0]).padStart(8, '0')}|${String(prev[1]).padStart(3, '0')}`;
          const b = `${String(e.ord[0]).padStart(8, '0')}|${String(e.ord[1]).padStart(3, '0')}`;
          expect(a <= b).toBe(true);
        }
        prev = e.ord;
      }
    }
  });
});
