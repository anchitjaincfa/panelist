/**
 * DOMAIN HOWLERS — the errors a reader who works in this field would catch in three seconds,
 * and that every type check and every unit test in this repository would happily ship.
 *
 * A DEA number on an LCSW, a claim dated next Tuesday, an NPI that fails its check digit, a
 * four-year-old clinician. None of these are type errors. All of them destroy the credibility
 * of every correct number on the same screen.
 *
 * Plus the dead-link sweep: acceptance criterion 12 says every `nav.config.ts` entry loads and
 * renders a real number, and nothing was checking that a route existed at all. `/eval` was
 * declared for the whole build and never written.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRESCRIBER_LICENSE_TYPES } from '../../core/events';
import type { WorldState } from '../../core/world';
import { fromIso } from '../../engine/dates';
import { npiCheckDigit } from '../../fixtures/names';
import { SCENARIOS } from '../../fixtures/worlds/index';
import { world } from '../../engine/step';
import { NAV } from '../../app/nav.config';

const WORLDS: readonly WorldState[] = SCENARIOS.map((s) => world(s.seed, s.events, s.scenarioId));

/** The check digit is computed over the 9-digit base PREFIXED WITH `80840`, never bare Luhn. */
function npiIsValid(npi: string): boolean {
  if (npi.length !== 10) return false;
  if (npi[0] !== '1' && npi[0] !== '2') return false;
  if (!/^\d{10}$/.test(npi)) return false;
  return String(npiCheckDigit(npi.slice(0, 9))) === npi[9];
}

describe('no domain howlers in any shipped scenario', () => {
  it('every NPI passes the 80840-prefixed check digit and starts 1 or 2', () => {
    let checked = 0;
    for (const w of WORLDS) {
      for (const p of Object.values(w.observed.providers)) {
        if (p.npi === null || p.npi.length === 0) continue;
        checked += 1;
        expect(npiIsValid(p.npi), `${w.meta.scenarioId} ${p.id} npi ${p.npi}`).toBe(true);
      }
    }
    expect(checked, 'no NPI in any scenario - the check would be vacuous').toBeGreaterThan(0);
    // The generator itself, so a bad NPI cannot enter through a new fixture either.
    expect(npiIsValid('1417309625')).toBe(false);
    expect(npiIsValid('1417309626')).toBe(true);
  });

  it('never puts a DEA or CDS registration on a non-prescriber', () => {
    for (const w of WORLDS) {
      for (const d of Object.values(w.observed.documents)) {
        if (d.kind !== 'dea_registration' && d.kind !== 'cds_registration') continue;
        expect(d.subject.s).toBe('provider');
        if (d.subject.s !== 'provider') continue;
        const p = w.observed.providers[d.subject.providerId];
        expect(p).toBeDefined();
        if (p === undefined || p.licenseType === null) continue;
        // DEA/CDS applies ONLY to prescribers. An LCSW does not prescribe.
        expect(PRESCRIBER_LICENSE_TYPES).toContain(p.licenseType);
      }
    }
  });

  it('bills nothing before the session happened, and dates nothing after today', () => {
    for (const w of WORLDS) {
      for (const c of Object.values(w.observed.claims)) {
        expect(c.dosDay).toBeLessThanOrEqual(w.meta.today);
        expect(c.dosIso).not.toBe('1970-01-01');
        expect(fromIso(c.dosIso)).toBe(c.dosDay);
        // A claim billed for a session that has not happened yet. `solo-lmft-tulsa` and
        // `psyd-sacramento` both did this: the clock stood five days behind the date of
        // service, and every check in the build looked at the END of the fixture, where the
        // clock had caught up and the claim looked ordinary again.
        if (c.createdOn !== undefined) {
          expect(c.dosDay, `${w.meta.scenarioId} ${c.id} billed before the session`)
            .toBeLessThanOrEqual(c.createdOn);
        }
        if (c.submittedOn !== null) {
          expect(c.dosDay, `${w.meta.scenarioId} ${c.id} submitted before the session`)
            .toBeLessThanOrEqual(c.submittedOn);
        }
      }
    }
  });

  it('has nobody implausibly young and no date at the epoch anywhere in observed', () => {
    const offenders: string[] = [];
    const walk = (v: unknown, path: string): void => {
      if (typeof v === 'string') {
        if (v === '1970-01-01') offenders.push(`${path} = 1970-01-01`);
        if (v === 'Invalid Date' || v === '$NaN' || v === 'NaN') offenders.push(`${path} = ${v}`);
        return;
      }
      if (Array.isArray(v)) {
        v.forEach((x, i) => { walk(x, `${path}[${String(i)}]`); });
        return;
      }
      if (v !== null && typeof v === 'object') {
        for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, `${path}.${k}`);
      }
    };
    for (const w of WORLDS) {
      walk(w.observed, w.meta.scenarioId);
      for (const p of Object.values(w.observed.providers)) {
        if (p.dobIso === null) continue;
        // A licensed behavioural-health clinician is not four years old. Eighteen years is a
        // floor no real licence could be under, so anything below it is a fixture bug.
        const eighteenYears = 6570;
        expect(
          w.meta.today - fromIso(p.dobIso),
          `${w.meta.scenarioId} ${p.id} born ${p.dobIso}`
        ).toBeGreaterThan(eighteenYears);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('every nav entry is a route that exists', () => {
  const root = process.cwd();

  function pageFor(href: string): string | null {
    const tail = href === '/' ? '' : href;
    for (const base of [join('src', 'app'), join('src', 'app', '(app)')]) {
      const p = join(root, base, tail, 'page.tsx');
      if (existsSync(p)) return p;
    }
    return null;
  }

  it('has at least one entry, and none of them is dark', () => {
    expect(NAV.length).toBeGreaterThan(0);
    for (const entry of NAV) {
      expect(entry.enabled, `${entry.href} is declared and disabled`).toBe(true);
    }
  });

  for (const entry of NAV) {
    it(`${entry.href} resolves to a page`, () => {
      const page = pageFor(entry.href);
      // A dead link is worse than an absent one: delete the entry rather than ship the 404.
      expect(page, `nav declares ${entry.href} and no page.tsx exists for it`).not.toBeNull();
    });
  }

  it('no shipped screen carries a placeholder marker', () => {
    // Belt and braces with ci/greps.mjs: the gate lives in CI, the reason lives here.
    const marker = ['data', 'placeholder'].join('-');
    const check = (file: string): void => {
      if (!existsSync(file)) return;
      expect(readFileSync(file, 'utf8').includes(marker), `${file}`).toBe(false);
    };
    for (const entry of NAV) {
      const page = pageFor(entry.href);
      if (page !== null) check(page);
    }
  });
});
