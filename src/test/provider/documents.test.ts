/**
 * The document vault and the expirables radar.
 *
 * Two things this file exists to stop:
 *  - a DEA or CDS field appearing anywhere near a non-prescriber;
 *  - an expiry date rendered on its own, with no relation to the application it would kill.
 */
import { describe, expect, it } from 'vitest';
import { CAQH_FIELDS, DOCUMENT_KINDS, isPrescriber, requiredDocumentKinds } from '../../data/rulebook/caqh';
import { MALPRACTICE_MINIMUM_CENTS } from '../../data/rulebook/process';
import { parseMalpracticeLabel, providerScreenModel } from '../../engine/provider';
import { providerDemoWorld } from '../../fixtures/provider/world';

describe('DEA and CDS are prescriber-only', () => {
  it('the rulebook agrees with the frozen prescriber list', () => {
    expect(isPrescriber('PMHNP')).toBe(true);
    expect(isPrescriber('MD')).toBe(true);
    for (const lt of ['LCSW', 'LMFT', 'LPC', 'LMHC', 'PsyD', 'PhD'] as const) {
      expect(isPrescriber(lt)).toBe(false);
      expect(requiredDocumentKinds(lt)).not.toContain('dea_registration');
      expect(requiredDocumentKinds(lt)).not.toContain('cds_registration');
    }
    expect(requiredDocumentKinds('PMHNP')).toContain('dea_registration');
    expect(requiredDocumentKinds('PMHNP')).toContain('cds_registration');
  });

  it('no DEA or CDS field is rendered anywhere on a non-prescriber screen', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    expect(m?.licenseTypeLabel).toBe('LMFT');
    expect(m?.profile.deaApplicable).toBe(false);

    const fieldKeys = (m?.caqh.sections ?? []).flatMap((s) => s.fields.map((f) => f.fieldKey));
    expect(fieldKeys).not.toContain('professional_ids.dea');
    expect(fieldKeys).not.toContain('professional_ids.cds');
    expect(fieldKeys).not.toContain('training.board_certification');

    const missing = (m?.vault.missingRequired ?? []).map((x) => x.kind);
    expect(missing).not.toContain('dea_registration');
    expect(missing).not.toContain('cds_registration');

    const blob = JSON.stringify(m?.vault) + JSON.stringify(m?.radar.rows);
    expect(blob).not.toContain('DEA registration MH');
  });

  it('a prescriber does get them, and they are on the radar', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_2');
    expect(m?.profile.deaApplicable).toBe(true);
    const fieldKeys = (m?.caqh.sections ?? []).flatMap((s) => s.fields.map((f) => f.fieldKey));
    expect(fieldKeys).toContain('professional_ids.dea');
    expect(fieldKeys).toContain('professional_ids.cds');
    const kinds = (m?.radar.rows ?? []).map((r) => r.kindLabel);
    expect(kinds).toContain('DEA registration');
    expect(kinds).toContain('State CDS registration');
  });

  it('every prescriber-only field in the rulebook is flagged as such', () => {
    const deaish = CAQH_FIELDS.value.filter(
      (f) => f.documentKind === 'dea_registration' || f.documentKind === 'cds_registration',
    );
    expect(deaish.length).toBe(2);
    for (const f of deaish) expect(f.prescriberOnly).toBe(true);
    for (const d of DOCUMENT_KINDS.value) {
      if (d.kind === 'dea_registration' || d.kind === 'cds_registration') {
        expect(d.prescriberOnly).toBe(true);
      }
    }
  });
});

describe('malpractice limits', () => {
  it('the market minimum is $1M per occurrence and $3M aggregate', () => {
    expect(MALPRACTICE_MINIMUM_CENTS.value.perOccurrence).toBe(100_000_000);
    expect(MALPRACTICE_MINIMUM_CENTS.value.aggregate).toBe(300_000_000);
  });

  it('reads the limits off the certificate label in either notation', () => {
    const short = parseMalpracticeLabel('Malpractice COI, $1M/$3M');
    expect(short.perOccurrenceCents).toBe(100_000_000);
    expect(short.aggregateCents).toBe(300_000_000);
    expect(short.meetsMinimum).toBe(true);

    const long = parseMalpracticeLabel('COI $1,000,000 per occurrence / $3,000,000 aggregate');
    expect(long.meetsMinimum).toBe(true);

    const low = parseMalpracticeLabel('Malpractice COI, $1M per occurrence / $1M aggregate');
    expect(low.meetsMinimum).toBe(false);
  });

  it('an unreadable label is UNKNOWN, never a confident failure', () => {
    const none = parseMalpracticeLabel('Certificate of insurance on file');
    expect(none.perOccurrenceCents).toBeNull();
    expect(none.meetsMinimum).toBeNull();

    const one = parseMalpracticeLabel('Malpractice COI, $1M');
    expect(one.perOccurrenceCents).toBe(100_000_000);
    expect(one.aggregateCents).toBeNull();
    expect(one.meetsMinimum).toBeNull();
  });

  it('the demo shows one certificate that meets the minimum and one that does not', () => {
    const world = providerDemoWorld();
    expect(providerScreenModel(world, 'prv_1')?.profile.malpracticeMeetsMinimum).toBe(true);
    expect(providerScreenModel(world, 'prv_2')?.profile.malpracticeMeetsMinimum).toBe(false);
  });
});

describe('expirables radar', () => {
  it('reports every expiry against the application timeline, not on its own', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    const coi = (m?.radar.rows ?? []).filter((r) => r.documentId === 'doc_2')[0];
    expect(coi).toBeDefined();
    expect(coi?.expires.iso).toBe('2026-08-18');
    // Northbridge was submitted 2026-06-15 and its median window is 75 days: 2026-08-29.
    expect(coi?.headlineLabel).toContain('11 days before');
    expect(coi?.headlineLabel).toContain('Northbridge Health Plan');
    expect(coi?.headlineLabel).toContain('Aug 29, 2026');
    expect(coi?.clashes[0]?.severe).toBe(true);
    expect(coi?.tone).toBe('late');
  });

  it('says so plainly when nothing clashes', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    const okLicence = (m?.radar.rows ?? []).filter((r) => r.expires.iso === '2027-06-30')[0];
    expect(okLicence?.clashes.length).toBe(0);
    expect(okLicence?.headlineLabel).toContain('clear of every projected committee date');
    expect(okLicence?.tone).toBe('ok');
  });

  it('tracks the attestation clock as an expirable alongside the documents', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    const att = (m?.radar.rows ?? []).filter((r) => r.documentId === null)[0];
    expect(att?.kindLabel).toBe('CAQH attestation');
    expect(att?.expires.iso).toBe('2026-08-08');
    expect(att?.consequenceIfLapsed).toContain('blocks new applications');
  });

  it('rows are in a total order by expiry date', () => {
    const rows = providerScreenModel(providerDemoWorld(), 'prv_1')?.radar.rows ?? [];
    const isos = rows.map((r) => r.expires.iso);
    expect(isos).toEqual(isos.slice().sort());
  });

  it('every document kind that can expire carries a consequence sentence', () => {
    for (const d of DOCUMENT_KINDS.value) {
      expect(d.consequenceIfLapsed.length).toBeGreaterThan(20);
    }
  });
});

describe('payer authorization inside CAQH', () => {
  it('names the plan that reads CAQH and was never authorized', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    expect(m?.caqh.unauthorizedPayerLabels).toEqual(['Meridian Choice']);
    expect(m?.caqh.authorizationWarning).toContain('opt-in per plan');
    const stalled = m?.caqh.stalledByAuthorization ?? [];
    expect(stalled.length).toBe(1);
    expect(stalled[0]?.applicationId).toBe('app_4');
    expect(stalled[0]?.overdue).toBe(true);
  });

  it('does not blame a missing authorization at a plan that never reads CAQH', () => {
    const m = providerScreenModel(providerDemoWorld(), 'prv_1');
    // Cascadia Behavioral applies on its own portal, so its authorization state is irrelevant.
    expect(m?.caqh.unauthorizedPayerLabels).not.toContain('Cascadia Behavioral');
    expect(m?.caqh.caqhIrrelevantPayerLabels).toContain('Cascadia Behavioral');
    expect(m?.caqh.caqhIrrelevantPayerLabels).toContain('Medicare');
  });
});
