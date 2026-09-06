/**
 * The work-history gap detector, and the line it must not cross.
 *
 * Panelist detects a gap, ASKS for the reason, and formats the answer into each plan's
 * wording. It never infers a reason. The last two tests in this file are what stop that from
 * quietly changing.
 */
import { describe, expect, it } from 'vitest';
import type { ObservedProvider } from '../../core/world';
import { isoDate } from '../../core/brand';
import { fromIso } from '../../engine/dates';
import { providerScreenModel, workHistoryGaps } from '../../engine/provider';
import { GAP_EXPLANATION_TEMPLATES, GAP_REASON_IS_USER_SUPPLIED } from '../../data/rulebook/caqh';
import { WORK_HISTORY_GAP_DAYS } from '../../data/rulebook/process';
import { formatGapExplanation } from '../../view/provider';
import { providerDemoWorld } from '../../fixtures/provider/world';

function provider(
  segments: readonly { from: string; to: string | null; why?: string }[],
): ObservedProvider {
  return {
    id: 'prv_1',
    legalName: 'Test Provider',
    npi: null,
    licenseType: 'LMFT',
    taxonomyCode: null,
    email: null,
    phone: null,
    dobIso: null,
    ssnLast4: null,
    mailingAddress: null,
    primaryPracticeLocationId: null,
    primaryTin: null,
    medicareIdPtan: null,
    medicaidId: null,
    gender: null,
    languages: [],
    licenses: [],
    workHistory: segments.map((s, i) => ({
      employer: `Employer ${String(i)}`,
      fromIso: isoDate(s.from),
      toIso: s.to === null ? null : isoDate(s.to),
      gapExplanation: s.why ?? null,
    })),
    caqh: {
      caqhProviderId: null, lastAttestedOn: null, completedSections: [], authorizedPayerIds: [],
    },
  };
}

const TODAY = fromIso('2026-08-01');

describe('work-history gap detector', () => {
  it('uses the 30-day rulebook threshold', () => {
    expect(WORK_HISTORY_GAP_DAYS.value).toBe(30);
  });

  it('pins the boundary: exactly 30 days is not a gap, 31 days is', () => {
    // Role A ends 2026-01-31. A gap of exactly 30 days runs 2026-02-01..2026-03-02,
    // so role B starting 2026-03-03 leaves 30 days uncovered.
    const thirty = workHistoryGaps(
      provider([{ from: '2025-01-01', to: '2026-01-31' }, { from: '2026-03-03', to: null }]),
      null, TODAY,
    );
    expect(thirty.length).toBe(0);

    const thirtyOne = workHistoryGaps(
      provider([{ from: '2025-01-01', to: '2026-01-31' }, { from: '2026-03-04', to: null }]),
      null, TODAY,
    );
    expect(thirtyOne.length).toBe(1);
    expect(thirtyOne[0]?.days).toBe(31);
    expect(thirtyOne[0]?.fromDay).toBe(fromIso('2026-02-01'));
    expect(thirtyOne[0]?.toDay).toBe(fromIso('2026-03-03'));
  });

  it('counts the leading gap from professional school when the date is known', () => {
    const gaps = workHistoryGaps(
      provider([{ from: '2018-09-04', to: null }]), fromIso('2018-05-12'), TODAY,
    );
    expect(gaps.length).toBe(1);
    expect(gaps[0]?.sinceSchool).toBe(true);
    expect(gaps[0]?.days).toBe(114);
  });

  it('checks nothing before the first role when there is no school date, and says so', () => {
    const gaps = workHistoryGaps(provider([{ from: '2018-09-04', to: null }]), null, TODAY);
    expect(gaps.length).toBe(0);
    const m = providerScreenModel(providerDemoWorld(), 'prv_2');
    expect(m?.gaps.timelineStartNote).toContain('professional-school completion date');
  });

  it('overlapping roles never produce a gap', () => {
    const gaps = workHistoryGaps(
      provider([
        { from: '2020-01-01', to: '2024-12-31' },
        { from: '2023-06-01', to: '2026-07-31' },
      ]),
      null, TODAY,
    );
    expect(gaps.length).toBe(0);
  });

  it('flags a trailing gap when the most recent role has ended', () => {
    const gaps = workHistoryGaps(
      provider([{ from: '2020-01-01', to: '2026-01-31' }]), null, TODAY,
    );
    expect(gaps.length).toBe(1);
    expect(gaps[0]?.days).toBe(181);
    expect(gaps[0]?.explanation).toBeNull();
  });

  it('the demo world has exactly one unexplained gap, of 60 days', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    const gapRows = (m?.gaps.rows ?? []).filter((r) => r.isGap);
    expect(gapRows.length).toBe(3);
    const open = gapRows.filter((r) => r.explanation === null);
    expect(open.length).toBe(1);
    expect(open[0]?.gapLengthLabel).toBe('60 days');
    expect(open[0]?.gapFromIso).toBe('2026-01-01');
    expect(open[0]?.gapToIso).toBe('2026-03-01');
    expect(m?.gaps.unexplainedCountLabel).toBe('1 gap still needs an explanation');
  });
});

describe('gap explanations are the user’s words, formatted', () => {
  it('the rulebook says so, and no template carries a default reason', () => {
    expect(GAP_REASON_IS_USER_SUPPLIED.value).toBe(true);
    for (const t of GAP_EXPLANATION_TEMPLATES.value) {
      expect(t.template).toContain('{reason}');
    }
  });

  it('every plan gets its own phrasing of the same answer', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    const row = (m?.gaps.rows ?? []).filter((r) => r.isGap && r.explanation === null)[0];
    expect(row).toBeDefined();
    if (row === undefined) return;
    expect(row.templates.length).toBe(GAP_EXPLANATION_TEMPLATES.value.length);

    const answer = 'Closed the group practice and spent the winter setting up my own.';
    const rendered = row.templates.map((t) => formatGapExplanation(row, t.template, answer));
    for (const text of rendered) {
      expect(text).toContain(answer);
      expect(text).toContain('Jan 1, 2026');
      expect(text).toContain('Mar 1, 2026');
      expect(text).toContain('60 days');
      expect(text).not.toContain('{');
    }
    // Same answer, genuinely different wording per plan.
    expect(new Set(rendered).size).toBe(rendered.length);
  });

  it('an empty answer leaves the token visible rather than inventing a reason', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    const row = (m?.gaps.rows ?? []).filter((r) => r.isGap && r.explanation === null)[0];
    expect(row).toBeDefined();
    if (row === undefined) return;
    const t = row.templates[0]?.template ?? '';
    expect(formatGapExplanation(row, t, '   ')).toContain('{reason}');
  });
});
