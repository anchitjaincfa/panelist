/**
 * The `view/` layer: it selects, it never computes.
 *
 * `app/**` calls these builders, they call `engine/provider.ts`, and everything that reaches a
 * component is already a string. This file also pins the determinism claim — the same world
 * produces the same screen with the wall clock, the locale and the random source all removed.
 */
import { describe, expect, it } from 'vitest';
import {
  caqhView, chipTone, documentVaultView, expirablesRadarView, gapDetectorView,
  providerProfileView, providerScreen, providerScreens,
} from '../../view/provider';
import { DEMO_LICENSE_TYPES, providerDemoWorld } from '../../fixtures/provider/world';
import { forbidAmbient } from '../harness/noAmbient';

const WORLD = providerDemoWorld();

describe('provider screens', () => {
  it('cover both a prescribing and a non-prescribing licence type', () => {
    const models = providerScreens(WORLD);
    expect(models.map((m) => m.licenseTypeLabel)).toEqual([...DEMO_LICENSE_TYPES]);
    expect(models.filter((m) => m.profile.deaApplicable).length).toBe(1);
  });

  it('are returned in provider-id order, with a total order inside every list', () => {
    const models = providerScreens(WORLD);
    expect(models.map((m) => m.providerId)).toEqual(['prv_1', 'prv_2']);
    for (const m of models) {
      const radar = m.radar.rows.map((r) => r.expires.iso);
      expect(radar).toEqual(radar.slice().sort());
      const sections = m.caqh.sections.map((s) => s.sectionKey);
      expect(new Set(sections).size).toBe(sections.length);
      expect(sections.length).toBe(13);
    }
  });

  it('every sub-view selects the same model the screen carries', () => {
    const screen = providerScreen(WORLD, 'prv_1');
    expect(screen.body).not.toBeNull();
    expect(providerProfileView(WORLD, 'prv_1')).toEqual(screen.body?.profile);
    expect(caqhView(WORLD, 'prv_1')).toEqual(screen.body?.caqh);
    expect(gapDetectorView(WORLD, 'prv_1')).toEqual(screen.body?.gaps);
    expect(documentVaultView(WORLD, 'prv_1')).toEqual(screen.body?.vault);
    expect(expirablesRadarView(WORLD, 'prv_1')).toEqual(screen.body?.radar);
  });

  it('an unknown provider is an empty state, not a blank screen or a throw', () => {
    const screen = providerScreen(WORLD, 'prv_404');
    expect(screen.body).toBeNull();
    expect(screen.empty?.title).toBe('No provider record yet');
    expect(providerProfileView(WORLD, 'prv_404')).toBeNull();
  });

  it('maps the no-deadline tone to a neutral chip rather than an alarm', () => {
    expect(chipTone('none')).toBe('neutral');
    expect(chipTone('late')).toBe('late');
    expect(chipTone('warn')).toBe('warn');
    expect(chipTone('ok')).toBe('ok');
  });

  it('are computed without a wall clock, a locale or a random draw', () => {
    const before = JSON.stringify(providerScreens(WORLD));
    const restore = forbidAmbient();
    try {
      expect(JSON.stringify(providerScreens(providerDemoWorld()))).toBe(before);
    } finally {
      restore();
    }
  });

  it('never render an unknown as a zero or a blank', () => {
    for (const m of providerScreens(WORLD)) {
      for (const t of m.tiles) expect(t.value.length).toBeGreaterThan(0);
      for (const f of m.profile.facts) expect(f.value.length).toBeGreaterThan(0);
      for (const s of m.caqh.sections) expect(s.fieldsCompleteLabel.length).toBeGreaterThan(0);
    }
  });

  it('carry the synthetic-data notice on the page header', () => {
    expect(providerScreen(WORLD, 'prv_1').header.syntheticDataNotice).toBe(true);
  });
});
