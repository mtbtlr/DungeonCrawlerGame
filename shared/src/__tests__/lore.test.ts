import { describe, expect, it } from 'vitest';
import {
  createInitialNemesis,
  createSeededRng,
  ensureStoryState,
  EQUIPMENT_DEFS,
  HERO_TRAITS,
  NEMESIS_TEMPLATES,
  PARTY_BONDS,
  pickUniqueRelicForTier,
  rollClassMatchedEquipment,
  STORY_DILEMMA_TEMPLATES,
  TOWN_NPC_ATTITUDES,
  UNIQUE_RELIC_EQUIPMENT_DEFS,
  type PartyDoc,
} from '../index.js';

describe('lore catalogs & Campaign Story State helpers', () => {
  it('provides traits, bonds, attitudes, nemeses, dilemmas, and unique relics for Tiers 1-4', () => {
    expect(HERO_TRAITS.length).toBeGreaterThanOrEqual(5);
    expect(PARTY_BONDS.some((b) => b.id === 'ai_surprise')).toBe(true);
    expect(TOWN_NPC_ATTITUDES.length).toBeGreaterThanOrEqual(5);
    expect(STORY_DILEMMA_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const d of STORY_DILEMMA_TEMPLATES) {
      expect(d.choices.length).toBeGreaterThanOrEqual(2);
      expect(d.choices.length).toBeLessThanOrEqual(3);
    }

    for (const tier of [1, 2, 3, 4] as const) {
      expect(NEMESIS_TEMPLATES.some((n) => n.tier === tier)).toBe(true);
      const relic = pickUniqueRelicForTier(tier, `seed-${tier}`);
      expect(relic.tier).toBe(tier);
      const def = EQUIPMENT_DEFS[relic.equipmentId];
      expect(def?.unique).toBe(true);
      expect(def?.allowedClasses).toBeUndefined();
    }
    expect(Object.keys(UNIQUE_RELIC_EQUIPMENT_DEFS)).toHaveLength(12);
  });

  it('excludes unique relics from random class-matched loot drops', () => {
    const rng = createSeededRng(42);
    for (let i = 0; i < 60; i++) {
      const drop = rollClassMatchedEquipment('fighter', 'common', rng, ((i % 4) + 1) as 1 | 2 | 3 | 4);
      expect(drop?.unique).not.toBe(true);
    }
  });

  it('lazily hydrates legacy PartyDoc records missing storyState', () => {
    const legacyParty: PartyDoc = {
      id: 'party_legacy',
      name: 'Old Guard',
      originStory: 'Formed long ago.',
      memberIds: ['c1'],
      difficulty: 'normal',
      campaignLog: ['Conquered Crypt'],
      townState: { unlocked: true },
      updatedAt: new Date().toISOString(),
    };
    const state = ensureStoryState(legacyParty, 2);
    expect(state.nemesis.tier).toBe(2);
    expect(state.nemesis.trailProgress).toBe(0);
    expect(state.activeClues).toEqual([]);
    expect(state.decisions).toEqual([]);
    expect(state.chronicle).toEqual([]);
    expect(state.specialQuests).toEqual([]);
    expect(state.unlockedRelics).toEqual([]);

    const nem = createInitialNemesis(3, 'abc', 2, 1);
    expect(nem.arcNumber).toBe(2);
    expect(nem.defeatedCount).toBe(1);
    expect(nem.tier).toBe(3);
  });
});
