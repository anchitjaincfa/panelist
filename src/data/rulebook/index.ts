/**
 * Rulebook barrel. Every constant in `data/rulebook/**` carries `{value, provenance, source,
 * lastVerified, note}`. Nothing on screen is authored.
 *
 * `RULES_VERSION` is part of the cache identity `(seed, rulesVersion, prefixDigest)` and of
 * the shared-link envelope: a link made under an older version shows a banner plus
 * "replay under current rules".
 *
 * Domain agents ADD `data/rulebook/<domain>.ts` files and re-export them from here. The topic
 * files below are Foundation-owned and frozen.
 */
export const RULES_VERSION = '2026.09.05';

export type { Cited, ProvenanceKind } from './cited';
export { cited, unknowable, VERIFIED } from './cited';

export * from './payers';
export * from './medicare';
export * from './cpt';
export * from './carc';
export * from './channels';
export * from './actions';
export * from './benchmarks';
export * from './process';
export * from './platforms';
export * from './timelyFiling';
export * from './telehealth';

/* Domain rulebooks added by the breadth agents. Re-exported here so that
 * `data/rulebook` is one barrel and no consumer has to know which file a cited
 * constant lives in. (Integration: these five were missing.) */
export * from './caqh';
export * from './credentialing';
export * from './enrollment';
export * from './revenue';
export * from './public';

/**
 * Copy that must never appear in this product is enumerated in `ci/banned-copy.txt`, NOT here.
 * Listing the literals in a source file would make the CI grep fire on the guard itself.
 */
export const FABRICATED_STAT_NOTE =
  'The IdeaBrowser therapist-count figure is unverified, has no primary source and is likely '
  + 'fabricated. It does not appear in this product. The verified claim is that mental-health '
  + 'providers per 100,000 rose 57% between September 2018 and September 2025 (America’s '
  + 'Health Rankings), and that figure is NPI-registration based.';
