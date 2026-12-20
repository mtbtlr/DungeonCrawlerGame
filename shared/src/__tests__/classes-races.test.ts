import { describe, expect, it } from 'vitest';
import {
  CLASS_DEFS,
  CLASS_LIST,
  getLevelForXp,
  getSignatureRankForLevel,
  getUnlockedAbilities,
  LEVEL_XP_THRESHOLDS,
  MAX_LEVEL,
  PERK_MILESTONE_LEVELS,
  RACE_DEFS,
  RACE_LIST,
} from '../index.js';

describe('Classes and Races', () => {
  it('defines exactly 7 classes including Wizard and White Wizard with universal First Aid', () => {
    expect(CLASS_LIST).toHaveLength(7);
    const ids = CLASS_LIST.map((c) => c.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'fighter',
        'berserker',
        'paladin',
        'rogue',
        'ranger',
        'wizard',
        'white_wizard',
      ]),
    );

    for (const cls of CLASS_LIST) {
      const firstAid = cls.abilities.find((a) => a.id === 'first_aid');
      expect(firstAid).toBeDefined();
      expect(firstAid?.mpCost).toBe(1);
      expect(firstAid?.canRevive).toBe(true);
      expect(cls.abilities.find((a) => a.id === cls.signatureAbilityId)).toBeDefined();
      expect(cls.perks.filter((p) => p.levelRequired === 4)).toHaveLength(2);
    }
  });

  it('includes Blood Tap on Wizard and Twin Blessing with ranged revive on White Wizard', () => {
    const bloodTap = CLASS_DEFS.wizard.abilities.find((a) => a.id === 'blood_tap');
    expect(bloodTap?.hpCost).toBeGreaterThan(0);
    expect(bloodTap?.grantsMp).toBeGreaterThan(0);

    const twinBlessing = CLASS_DEFS.white_wizard.abilities.find(
      (a) => a.id === 'twin_blessing',
    );
    expect(twinBlessing?.twinable).toBe(true);
    expect(twinBlessing?.canRevive).toBe(true);
    expect(twinBlessing?.range).toBeGreaterThanOrEqual(4);
  });

  it('unlocks new abilities progressively from Level 1 to Level 5', () => {
    const lv1 = getUnlockedAbilities('wizard', 1).map((a) => a.id);
    const lv2 = getUnlockedAbilities('wizard', 2).map((a) => a.id);
    const lv5 = getUnlockedAbilities('wizard', 5).map((a) => a.id);

    expect(lv1).toContain('first_aid');
    expect(lv1).toContain('blood_tap');
    expect(lv2.length).toBeGreaterThan(lv1.length);
    expect(lv5).toContain('fireball');
  });

  it('defines 5 races with positive-only passives and no negative stat penalties', () => {
    expect(RACE_LIST).toHaveLength(5);
    expect(Object.keys(RACE_DEFS)).toEqual(
      expect.arrayContaining(['human', 'elf', 'dwarf', 'halfling', 'half_orc']),
    );
    for (const race of RACE_LIST) {
      for (const value of Object.values(race.modifiers)) {
        expect(value).toBeGreaterThan(0);
      }
    }
  });

  it('models a 20-level XP threshold table', () => {
    expect(LEVEL_XP_THRESHOLDS).toHaveLength(MAX_LEVEL);
    expect(getLevelForXp(0)).toBe(1);
    expect(getLevelForXp(120)).toBe(2);
    expect(getLevelForXp(500)).toBe(4);
    expect(getLevelForXp(780)).toBe(5);
    expect(getLevelForXp(999999)).toBe(20);
  });

  it('defines Lv 4/8/12/16 perk pairs, Tiers 2-4 Runes, and Lv 20 Ultimates for all 7 classes', () => {
    for (const cls of CLASS_LIST) {
      for (const milestone of PERK_MILESTONE_LEVELS) {
        expect(cls.perks.filter((p) => p.levelRequired === milestone)).toHaveLength(2);
      }
      expect(cls.abilities.some((a) => a.unlockLevel >= 6 && a.unlockLevel <= 10)).toBe(true);
      expect(cls.abilities.some((a) => a.unlockLevel >= 11 && a.unlockLevel <= 15)).toBe(true);
      expect(cls.abilities.some((a) => a.unlockLevel >= 16 && a.unlockLevel <= 19)).toBe(true);
      expect(cls.abilities.some((a) => a.unlockLevel === 20)).toBe(true);
    }

    expect(getSignatureRankForLevel(1)).toBe(0);
    expect(getSignatureRankForLevel(5)).toBe(1);
    expect(getSignatureRankForLevel(10)).toBe(2);
    expect(getSignatureRankForLevel(15)).toBe(3);
    expect(getSignatureRankForLevel(20)).toBe(4);
  });
});
