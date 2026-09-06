/**
 * The NPI check digit is computed over the nine-digit base PREFIXED WITH `80840`, and the
 * first digit of a real NPI is 1 or 2. Textbook ten-digit Luhn produces numbers that look
 * right and are not, which is the single fastest way to lose a domain reader — so this file
 * implements textbook Luhn as well, and asserts the two DISAGREE.
 */
import { describe, expect, it } from 'vitest';
import { isValidNpi, npiCheckDigit } from '../../engine/provider';
import { FIXTURE_NPIS, makeNpi, npiCheckDigit as fixtureCheckDigit } from '../../fixtures/names';

/** Plain Luhn over the bare nine digits — the WRONG algorithm, here to prove it is wrong. */
function textbookLuhnCheckDigit(base9: string): number {
  let sum = 0;
  for (let i = 0; i < base9.length; i += 1) {
    const d = Number(base9.charAt(base9.length - 1 - i));
    if (i % 2 === 0) {
      const doubled = d * 2;
      sum += doubled > 9 ? doubled - 9 : doubled;
    } else {
      sum += d;
    }
  }
  const mod = sum % 10;
  return mod === 0 ? 0 : 10 - mod;
}

describe('NPI check digit', () => {
  it('agrees with the verified generator in src/fixtures/names.ts', () => {
    for (const npi of FIXTURE_NPIS) {
      expect(npi.length).toBe(10);
      expect(npiCheckDigit(npi.slice(0, 9))).toBe(fixtureCheckDigit(npi.slice(0, 9)));
    }
  });

  it('accepts every fixture NPI', () => {
    for (const npi of FIXTURE_NPIS) expect(isValidNpi(npi)).toBe(true);
  });

  it('disagrees with textbook ten-digit Luhn, and rejects the textbook answer', () => {
    let disagreements = 0;
    for (const npi of FIXTURE_NPIS) {
      const base9 = npi.slice(0, 9);
      const ours = npiCheckDigit(base9);
      const textbook = textbookLuhnCheckDigit(base9);
      if (ours === textbook) continue;
      disagreements += 1;
      expect(isValidNpi(`${base9}${String(textbook)}`)).toBe(false);
    }
    // If these two agreed on every sample the test would be vacuous.
    expect(disagreements).toBeGreaterThan(0);
  });

  it('requires a first digit of 1 or 2', () => {
    const npi = FIXTURE_NPIS[0] ?? '';
    expect(npi.charAt(0)).toBe('1');
    for (const lead of ['0', '3', '4', '9']) {
      expect(isValidNpi(`${lead}${npi.slice(1)}`)).toBe(false);
    }
  });

  it('rejects wrong lengths, non-digits and a wrong check digit', () => {
    expect(isValidNpi('')).toBe(false);
    expect(isValidNpi('140382915')).toBe(false);
    expect(isValidNpi('14038291570')).toBe(false);
    expect(isValidNpi('14038X9157')).toBe(false);
    const good = FIXTURE_NPIS[0] ?? '';
    const wrongLast = String((Number(good.charAt(9)) + 1) % 10);
    expect(isValidNpi(`${good.slice(0, 9)}${wrongLast}`)).toBe(false);
  });

  it('makeNpi round-trips through validation', () => {
    expect(isValidNpi(makeNpi('40382915'))).toBe(true);
    expect(npiCheckDigit('12345678')).toBe(-1);
  });
});
