/**
 * Fictional names for the simulated world.
 *
 * Everything here is INVENTED. No real clinician, practice, address or plan appears.
 *
 * These are chosen to read like entries in an actual provider directory: unremarkable,
 * regionally varied, occasionally awkward to spell. Names that have become machine-writing
 * tells — the Sarah Chens and Marcus Riveras — are deliberately absent, because a demo that
 * reads as generated is a demo nobody trusts with a number.
 */

export const FIRST_NAMES: readonly string[] = [
  'Doreen', 'Curtis', 'Lorraine', 'Terrence', 'Bethany', 'Roland', 'Charlene', 'Vincent',
  'Marlene', 'Grady', 'Yvonne', 'Dwayne', 'Rosalind', 'Wendell', 'Colleen', 'Neil',
  'Tamika', 'Stuart', 'Pilar', 'Hank', 'Meredith', 'Otis', 'Janine', 'Reuben',
  'Trisha', 'Dale', 'Marguerite', 'Clyde', 'Simone', 'Warren', 'Adele', 'Bryce',
  'Douglas', 'Kendra', 'Alvin', 'Suzanne', 'Franklin', 'Noreen', 'Emmett', 'Delphine',
  'Roscoe', 'Bernadette', 'Hollis', 'Junie', 'Merle', 'Odessa', 'Perry', 'Winifred',
];

export const LAST_NAMES: readonly string[] = [
  'Teagarden', 'Ruvalcaba', 'Okereke', 'Brandenburg', 'Pickering', 'Villalobos',
  'Stankiewicz', 'Hollingsworth', 'Aldana', 'Mattingly', 'Quintanilla', 'Nussbaum',
  'Fontenot', 'Delacruz', 'Whitcomb', 'Sandoval', 'Brubaker', 'Osei',
  'Kaminski', 'Trujillo', 'Reddick', 'Vandermeer', 'Lindquist', 'Boudreaux',
  'Ferrante', 'Halvorsen', 'Nakagawa', 'Escamilla', 'Pomeroy', 'Cardenas',
  'Steadman', 'Ibarra', 'Wojcik', 'Threadgill', 'Callender', 'Duplessis',
  'Marchetti', 'Bergstrom', 'Sarabia', 'Rutkowski', 'Ojeda', 'Pennington',
];

export const PRACTICE_NAMES: readonly string[] = [
  'Red Fork Counseling',
  'Arbor Lane Therapy',
  'Ninth Street Behavioral Health',
  'Wheatland Family Counseling',
  'Cross Timbers Psychology',
  'Sutter Creek Counseling',
  'Delta Ridge Behavioral',
  'Brickyard Family Therapy',
  'Foxtail Counseling Group',
  'Two Rivers Behavioral Associates',
  'Kestrel Street Psychology',
  'Elm Court Counseling',
];

export type FixtureLocation = {
  readonly label: string;
  readonly line1: string;
  readonly city: string;
  readonly stateCode: string;
  readonly postalCode: string;
};

export const LOCATIONS: readonly FixtureLocation[] = [
  { label: 'Main office', line1: '1418 S Peoria Ave, Ste 210', city: 'Tulsa', stateCode: 'OK', postalCode: '74120' },
  { label: 'Satellite office', line1: '9027 E 51st St, Ste C', city: 'Tulsa', stateCode: 'OK', postalCode: '74145' },
  { label: 'Midtown office', line1: '2311 J St, Ste 4', city: 'Sacramento', stateCode: 'CA', postalCode: '95816' },
  { label: 'Arden office', line1: '1720 Howe Ave, Ste 8', city: 'Sacramento', stateCode: 'CA', postalCode: '95825' },
  { label: 'Telehealth only', line1: 'Telehealth', city: 'Tulsa', stateCode: 'OK', postalCode: '74120' },
];

export const TAXONOMY_CODES: Readonly<Record<string, string>> = {
  LCSW: '1041C0700X',
  LMFT: '106H00000X',
  LPC: '101YP2500X',
  LMHC: '101YM0800X',
  PsyD: '103TC0700X',
  PhD: '103TC0700X',
  PMHNP: '363LP0808X',
  MD: '2084P0800X',
};

/**
 * Deterministic full name from an index. No randomness, no `Math.random`: the same index
 * always produces the same person, so a replay is stable.
 */
export function fullName(index: number): string {
  const i = Math.trunc(index);
  const f = FIRST_NAMES[((i % FIRST_NAMES.length) + FIRST_NAMES.length) % FIRST_NAMES.length];
  const lIndex = ((i * 7) % LAST_NAMES.length + LAST_NAMES.length) % LAST_NAMES.length;
  const l = LAST_NAMES[lIndex];
  return `${f ?? 'Doreen'} ${l ?? 'Teagarden'}`;
}

export function practiceName(index: number): string {
  const i = ((Math.trunc(index) % PRACTICE_NAMES.length) + PRACTICE_NAMES.length)
    % PRACTICE_NAMES.length;
  return PRACTICE_NAMES[i] ?? 'Red Fork Counseling';
}

export function fixtureLocation(index: number): FixtureLocation {
  const i = ((Math.trunc(index) % LOCATIONS.length) + LOCATIONS.length) % LOCATIONS.length;
  return LOCATIONS[i] ?? {
    label: 'Main office', line1: '1418 S Peoria Ave, Ste 210',
    city: 'Tulsa', stateCode: 'OK', postalCode: '74120',
  };
}

/**
 * NPI check digit. The Luhn base is the 9-digit NPI base PREFIXED WITH `80840`, and the first
 * digit of a real NPI is 1 or 2. Textbook Luhn over the bare 9 digits is WRONG and is one of
 * the known-wrong things this build does not reintroduce.
 */
export function npiCheckDigit(base9: string): number {
  const full = `80840${base9}`;
  let sum = 0;
  // Double every second digit counting from the RIGHT of the full 14-digit string.
  for (let i = 0; i < full.length; i += 1) {
    const ch = full.charAt(full.length - 1 - i);
    const d = Number(ch);
    if (!Number.isInteger(d)) return -1;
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

/** Build a Luhn-valid fictional NPI whose first digit is 1. */
export function makeNpi(base8: string): string {
  const base9 = `1${base8}`.slice(0, 9).padEnd(9, '0');
  const check = npiCheckDigit(base9);
  return check < 0 ? '' : `${base9}${String(check)}`;
}

/** Pre-computed, Luhn-valid, fictional NPIs. */
export const FIXTURE_NPIS: readonly string[] = [
  makeNpi('40382915'),
  makeNpi('55729103'),
  makeNpi('61847220'),
  makeNpi('72019468'),
  makeNpi('88304517'),
  makeNpi('93516074'),
  makeNpi('20674839'),
  makeNpi('31958602'),
];
