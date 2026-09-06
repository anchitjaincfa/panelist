/**
 * The clock. Two implementations exist by necessity — `view/public.advanceDayIndex` because the
 * presentation layer cannot reach the engine, and `engine/public.clampDayIndex` because that is
 * where the arithmetic belongs. This file asserts they agree across the whole range, so the
 * duplication cannot become a value-level seam bug.
 */
import { describe, expect, it } from 'vitest';
import { clampDayIndex, clockJumps, daysRemainingLabel, elapsedLabel } from '@/engine/public';
import { CLOCK_JUMPS, MAX_ADVANCED_DAYS } from '@/data/rulebook/public';
import { advanceDayIndex, clockView } from '@/view/public';

describe('clock bounds', () => {
  it('view and engine agree for every start day and every offered jump', () => {
    for (let start = 0; start <= MAX_ADVANCED_DAYS; start += 1) {
      for (const jump of CLOCK_JUMPS) {
        expect(advanceDayIndex(start, jump)).toBe(clampDayIndex(start + jump));
      }
    }
  });

  it('never leaves the range, including on a negative or absurd jump', () => {
    expect(advanceDayIndex(0, -5)).toBe(0);
    expect(advanceDayIndex(MAX_ADVANCED_DAYS, 30)).toBe(MAX_ADVANCED_DAYS);
    expect(advanceDayIndex(0, 100000)).toBe(MAX_ADVANCED_DAYS);
    expect(clampDayIndex(-1)).toBe(0);
    expect(clampDayIndex(MAX_ADVANCED_DAYS + 1)).toBe(MAX_ADVANCED_DAYS);
  });

  it('offers the three jumps the product is built around', () => {
    expect(CLOCK_JUMPS).toEqual([1, 7, 30]);
    expect(clockJumps(0).map((j) => j.days)).toEqual([1, 7, 30]);
  });

  it('clamps the last jump rather than refusing it, until there is nothing left', () => {
    const nearEnd = clockJumps(MAX_ADVANCED_DAYS - 5);
    expect(nearEnd[2]?.effectiveDays).toBe(5);
    expect(nearEnd[2]?.available).toBe(true);
    const atEnd = clockJumps(MAX_ADVANCED_DAYS);
    for (const j of atEnd) expect(j.available).toBe(false);
  });

  it('the view says it is at the bound exactly when it is', () => {
    expect(clockView(0).atBound).toBe(false);
    expect(clockView(MAX_ADVANCED_DAYS - 1).atBound).toBe(false);
    expect(clockView(MAX_ADVANCED_DAYS).atBound).toBe(true);
  });

  it('reads out day zero as nothing having happened, not as a zero', () => {
    expect(elapsedLabel(0)).toContain('nothing has happened yet');
    expect(elapsedLabel(1)).toContain('1 day elapsed');
    expect(daysRemainingLabel(0)).toBe('730 of 730 simulated days left');
    expect(daysRemainingLabel(MAX_ADVANCED_DAYS)).toBe('0 of 730 simulated days left');
  });
});
