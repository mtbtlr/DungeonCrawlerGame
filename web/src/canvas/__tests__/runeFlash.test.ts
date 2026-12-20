import { describe, expect, it } from 'vitest';
import { getRuneGlyph } from '@dungeon/shared';
import { computeRuneFlashMetrics } from '../pixelSprites.js';

describe('TV Rune Flash VFX metrics & glyph lookup', () => {
  it('scales in, pulses cleanly, and fades out across [0, 1]', () => {
    const start = computeRuneFlashMetrics(0);
    expect(start.alpha).toBe(0);
    expect(start.scale).toBeCloseTo(0.45, 2);

    const easeIn = computeRuneFlashMetrics(0.15);
    expect(easeIn.alpha).toBeGreaterThan(0.5);
    expect(easeIn.scale).toBeGreaterThan(0.7);

    const hold = computeRuneFlashMetrics(0.5);
    expect(hold.alpha).toBeGreaterThan(0.9);
    expect(hold.scale).toBeGreaterThan(0.9);
    expect(hold.scale).toBeLessThan(1.1);

    const fading = computeRuneFlashMetrics(0.95);
    expect(fading.alpha).toBeGreaterThan(0);
    expect(fading.alpha).toBeLessThan(0.3);

    const done = computeRuneFlashMetrics(1);
    expect(done.alpha).toBe(0);
  });

  it('resolves exact stroke geometry for combat and exploration Runes', () => {
    const charge = getRuneGlyph('charge_strike');
    expect(charge.lines.length).toBeGreaterThan(0);
    const aid = getRuneGlyph('first_aid');
    expect(aid.circles?.length).toBeGreaterThan(0);
    const unknown = getRuneGlyph('nonexistent_rune');
    expect(unknown.id).toBe('default');
  });
});
