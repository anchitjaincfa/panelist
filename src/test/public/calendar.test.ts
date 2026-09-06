/**
 * The sandbox calendar is a COMPILED PROJECTION of `engine/dates.ts`, not a second date
 * implementation. This file is what makes that claim true: it regenerates every one of the 731
 * entries from `addDays`/`toIso` and asserts equality, and it checks the lookup-based display
 * string against `engine/format.dateDisplay`.
 *
 * If they ever drift, this is a failing test rather than a wrong date on a screen.
 */
import { describe, expect, it } from 'vitest';
import { addDays, fromIso, toIso } from '@/engine/dates';
import { dateDisplay } from '@/engine/format';
import { isoToDisplay, SANDBOX_START_DAY } from '@/engine/public';
import {
  DAY_OF_MONTH_BY_DD, MAX_ADVANCED_DAYS, MONTH_ABBR_BY_MM, SANDBOX_CALENDAR,
  SANDBOX_START_ISO,
} from '@/data/rulebook/public';
import { isoDisplay, sandboxIso } from '@/view/public';

describe('sandbox calendar', () => {
  it('covers day 0 through the 730-day bound inclusive', () => {
    expect(SANDBOX_CALENDAR.length).toBe(MAX_ADVANCED_DAYS + 1);
    expect(SANDBOX_CALENDAR[0]).toBe(SANDBOX_START_ISO);
  });

  it('starts on the same day the reducer starts on', () => {
    expect(SANDBOX_START_DAY).toBe(fromIso(SANDBOX_START_ISO));
  });

  it('every entry equals engine/dates addDays + toIso', () => {
    for (let i = 0; i <= MAX_ADVANCED_DAYS; i += 1) {
      expect(SANDBOX_CALENDAR[i]).toBe(toIso(addDays(SANDBOX_START_DAY, i)));
    }
  });

  it('view sandboxIso agrees with the engine for every day in range', () => {
    for (let i = 0; i <= MAX_ADVANCED_DAYS; i += 1) {
      expect(sandboxIso(i)).toBe(toIso(addDays(SANDBOX_START_DAY, i)));
    }
  });

  it('the lookup display string equals engine/format dateDisplay', () => {
    for (let i = 0; i <= MAX_ADVANCED_DAYS; i += 1) {
      const iso = SANDBOX_CALENDAR[i] ?? '';
      const expected = dateDisplay(addDays(SANDBOX_START_DAY, i));
      expect(isoDisplay(iso)).toBe(expected);
      expect(isoToDisplay(iso)).toBe(expected);
    }
  });

  it('an out-of-range or malformed day never throws and never invents a date', () => {
    expect(sandboxIso(-1)).toBe('');
    expect(sandboxIso(MAX_ADVANCED_DAYS + 1)).toBe('');
    expect(isoDisplay('')).toBe('unknown');
    expect(isoDisplay('not-a-date')).toBe('unknown');
    expect(isoDisplay('2026-13-01')).toBe('unknown');
  });

  it('the month and day lookups are complete', () => {
    expect(Object.keys(MONTH_ABBR_BY_MM).length).toBe(12);
    expect(Object.keys(DAY_OF_MONTH_BY_DD).length).toBe(31);
  });
});
