import { describe, expect, it } from 'vitest';
import {
  CLASS_LIST,
  formatAbilityBonusChips,
  getAbilityDef,
  getRuneGlyph,
  getRuneGlyphSignature,
  RUNE_GLYPHS,
} from '../index.js';

describe('Unique Rune Glyph Registry & Bonus Chips', () => {
  it('defines a unique geometric Rune sigil for every ability across all 7 classes', () => {
    const allAbilityIds = new Set<string>();
    for (const cls of CLASS_LIST) {
      for (const ab of cls.abilities) {
        allAbilityIds.add(ab.id);
      }
    }

    expect(allAbilityIds.size).toBe(61);

    const seenSignatures = new Map<string, string>();
    for (const id of allAbilityIds) {
      expect(RUNE_GLYPHS[id], `Missing glyph for ${id}`).toBeDefined();
      const glyph = getRuneGlyph(id);
      expect(glyph.lines.length).toBeGreaterThanOrEqual(2);
      const sig = getRuneGlyphSignature(glyph);
      expect(
        seenSignatures.has(sig),
        `Duplicate glyph signature shared by ${id} and ${seenSignatures.get(sig)}`,
      ).toBe(false);
      seenSignatures.set(sig, id);
    }
  });

  it('formats structured bonus chips for dash, damage, AoE, heal, buff, and Blood Tap Runes', () => {
    const charge = getAbilityDef('fighter', 'charge_strike')!;
    const chargeChips = formatAbilityBonusChips(charge).map((c) => c.label);
    expect(chargeChips).toContain('1 MP');
    expect(chargeChips).toContain('1d10+3 Phys vs AC');
    expect(chargeChips).toContain('Dash 4 + Strike');

    const fireball = getAbilityDef('wizard', 'fireball')!;
    const fireChips = formatAbilityBonusChips(fireball).map((c) => c.label);
    expect(fireChips).toContain('4 MP');
    expect(fireChips).toContain('2d8+3 Mag vs MagDef');
    expect(fireChips).toContain('Full-Room LOS · 3x3 AoE');

    const firstAid = getAbilityDef('fighter', 'first_aid')!;
    const aidChips = formatAbilityBonusChips(firstAid).map((c) => c.label);
    expect(aidChips).toContain('Heal 1d6+4');
    expect(aidChips).toContain('Revives');
    expect(aidChips).toContain('Move Range');

    const bloodTap = getAbilityDef('wizard', 'blood_tap')!;
    expect(formatAbilityBonusChips(bloodTap, 0)[0]?.label).toBe('-5 HP → +4 MP (Free)');
    expect(formatAbilityBonusChips(bloodTap, 1)[0]?.label).toBe('-4 HP → +5 MP (Free)');

    const valor = getAbilityDef('white_wizard', 'battle_blessing')!;
    const valorChips = formatAbilityBonusChips(valor).map((c) => c.label);
    expect(valorChips).toContain('Whole Party');
    expect(valorChips).toContain('+2 Atk/+2 Mag · 2r');
  });
});
