/**
 * Shared-link bounds and the recoverable screens.
 *
 * The reviewers' point was that day one is: no data, one half-finished application, and zero
 * denials because there are zero claims. So the assertions here are about what the product says
 * when there is nothing, and about a link that arrives damaged or too large — never a blank
 * page, never a stack trace, always a way out.
 */
import { describe, expect, it } from 'vitest';
import {
  bytesLabel, checkPayload, encodedFillPercent, eventKindLabel, replaySummary,
  rulesVersionMessage,
} from '@/engine/public';
import {
  MAX_ADVANCED_DAYS, MAX_DECOMPRESSED_BYTES, MAX_ENCODED_BYTES, MAX_EVENTS,
} from '@/data/rulebook/public';
import { initial } from '@/engine/step';
import {
  boundedListEmpty, coldStartEmpty, corruptLinkError, kindLabel, noApplicationsEmpty,
  noClaimsEmpty, noEvidenceEmpty, noWorldError, oversizedLinkError, replayHistoryFor,
  replayHistoryView, scenarioHrefs, unknownScenarioError, versionBannerFor,
} from '@/view/public';

describe('payload bounds', () => {
  it('accepts a payload inside every bound', () => {
    const r = checkPayload({
      encodedBytes: 1024, decompressedBytes: 4096, eventCount: 12, daysAdvanced: 60,
    });
    expect(r.withinLimits).toBe(true);
    expect(r.breaches.length).toBe(0);
  });

  it('names every bound it breaks, with the actual value and the limit', () => {
    const r = checkPayload({
      encodedBytes: MAX_ENCODED_BYTES + 1,
      decompressedBytes: MAX_DECOMPRESSED_BYTES + 1,
      eventCount: MAX_EVENTS + 1,
      daysAdvanced: MAX_ADVANCED_DAYS + 1,
    });
    expect(r.withinLimits).toBe(false);
    expect(r.breaches.map((b) => b.bound)).toEqual([
      'encoded', 'decompressed', 'events', 'days',
    ]);
    for (const b of r.breaches) {
      expect(b.actualLabel.length).toBeGreaterThan(0);
      expect(b.limitLabel.length).toBeGreaterThan(0);
      expect(b.explanation.length).toBeGreaterThan(0);
    }
  });

  it('is inclusive at the boundary, not one off it', () => {
    const at = checkPayload({
      encodedBytes: MAX_ENCODED_BYTES,
      decompressedBytes: MAX_DECOMPRESSED_BYTES,
      eventCount: MAX_EVENTS,
      daysAdvanced: MAX_ADVANCED_DAYS,
    });
    expect(at.withinLimits).toBe(true);
  });

  it('formats bytes without a locale API and without toFixed', () => {
    expect(bytesLabel(0)).toBe('0 B');
    expect(bytesLabel(1023)).toBe('1,023 B');
    expect(bytesLabel(1024)).toBe('1.0 KiB');
    expect(bytesLabel(1536)).toBe('1.5 KiB');
    expect(bytesLabel(MAX_ENCODED_BYTES)).toBe('64.0 KiB');
  });

  it('reports the share of the link budget used to one decimal', () => {
    expect(encodedFillPercent(0)).toBe('0.0%');
    expect(encodedFillPercent(MAX_ENCODED_BYTES)).toBe('100.0%');
  });
});

describe('recoverable screens', () => {
  it('a corrupt link explains itself and offers a route that exists', () => {
    const e = corruptLinkError();
    expect(e.recoverable).toBe(true);
    expect(scenarioHrefs()).toContain(e.startOverHref);
    expect(e.body).not.toContain('undefined');
  });

  it('an oversized link says which bound, what it was, and what the limit is', () => {
    const e = oversizedLinkError('actions', '900 actions', '500 actions');
    expect(e.body).toContain('900 actions');
    expect(e.body).toContain('500 actions');
    expect(e.recoverable).toBe(true);
  });

  it('an unknown scenario and a missing world are both recoverable', () => {
    expect(unknownScenarioError('nope').recoverable).toBe(true);
    expect(noWorldError().recoverable).toBe(true);
    expect(scenarioHrefs()).toContain(noWorldError().startOverHref);
  });
});

describe('empty states say what to do next', () => {
  const empties = [
    coldStartEmpty(), noClaimsEmpty(), noApplicationsEmpty(), noEvidenceEmpty(),
    boundedListEmpty('denials'),
  ];

  it('none of them is just "no data"', () => {
    for (const e of empties) {
      expect(e.title.length).toBeGreaterThan(0);
      expect(e.body.length).toBeGreaterThan(40);
      expect(e.body.toLowerCase()).not.toBe('no data');
    }
  });

  it('every offered action points somewhere real', () => {
    for (const e of empties) {
      if (e.actionHref !== null) {
        expect(e.actionHref.startsWith('/demo/')).toBe(true);
      }
    }
  });

  it('cold start says that no data here is not no data at the practice', () => {
    expect(coldStartEmpty().body).toContain('not mean no data at your practice');
  });

  it('zero claims is explained as the normal day-one state, not as a failure', () => {
    expect(noClaimsEmpty().body).toContain('normal state on day one');
  });
});

describe('the version envelope', () => {
  it('shows only when the versions actually differ', () => {
    expect(versionBannerFor('2026.09.05', '2026.09.05').show).toBe(false);
    expect(versionBannerFor('2026.08.01', '2026.09.05').show).toBe(true);
  });

  it('names both versions and offers the replay action', () => {
    const b = versionBannerFor('2026.08.01', '2026.09.05');
    expect(b.message).toContain('2026.08.01');
    expect(b.message).toContain('2026.09.05');
    expect(b.replayActionLabel).toBe('Replay under current rules');
    expect(rulesVersionMessage('2026.08.01', '2026.09.05')).toContain('2026.08.01');
  });
});

describe('replay history', () => {
  it('an empty world offers a way to make one rather than showing a zero', () => {
    const v = replayHistoryFor([], []);
    expect(v.entries.length).toBe(0);
    expect(v.empty).not.toBeNull();
    expect(v.empty?.actionHref).not.toBeNull();
  });

  it('summarises a clock move in words, not in a raw event kind', () => {
    const v = replayHistoryFor(
      [{ id: 'ev_1', k: 'AdvanceClock', days: 30 }, { id: 'ev_2', k: 'AdvanceClock', days: 1 }],
      [],
    );
    expect(v.entries[0]?.summary).toBe('Moved the clock forward 30 days');
    expect(v.entries[1]?.summary).toBe('Moved the clock forward 1 day');
  });

  it('marks a rejected action as a recorded no-op with its reason', () => {
    const v = replayHistoryFor(
      [{ id: 'ev_1', k: 'SubmitClaim' }],
      [{ eventId: 'ev_1', code: 'ILLEGAL_TRANSITION', detail: 'not implemented' }],
    );
    expect(v.entries[0]?.rejected).toBe(true);
    expect(v.entries[0]?.rejectionLabel).toContain('ILLEGAL_TRANSITION');
  });

  it('humanises an event kind identically in engine and view', () => {
    for (const k of ['AdvanceClock', 'SetReadinessAnswer', 'OpenInvestigation']) {
      expect(kindLabel(k).toLowerCase()).toBe(eventKindLabel(k).toLowerCase());
    }
  });

  it('never calls itself a compliance record', () => {
    const v = replayHistoryFor([], []);
    expect(v.notAComplianceRecordNotice).toContain('not a compliance record');
    expect(replayHistoryView(initial(1, 'test')).notAComplianceRecordNotice)
      .toContain('not a compliance record');
  });

  it('reports the counters from the world it was given', () => {
    const s = replaySummary(initial(101, 'test'));
    expect(s.seedLabel).toBe('101');
    expect(s.rejectedLabel).toBe('no rejected actions');
    expect(s.eventCountLabel).toBe('0 of 500 actions');
  });
});
