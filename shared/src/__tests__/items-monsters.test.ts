import { describe, expect, it } from 'vitest';
import {
  addItemToInventory,
  computeEffectiveStats,
  CONSUMABLE_DEFS,
  createSeededRng,
  createStarterCharacter,
  DIFFICULTY_CONFIGS,
  EQUIPMENT_DEFS,
  getConsumablePrice,
  getEquipmentPrice,
  getPartyTier,
  getSellPrice,
  isEquipmentEligibleForClass,
  MONSTER_DEFS,
  removeItemFromInventory,
  rollClassMatchedEquipment,
} from '../index.js';

describe('Items, Monsters, and Difficulty', () => {
  it('models AC vs Magic Defense tradeoff on armor', () => {
    const heavyPlate = EQUIPMENT_DEFS['heavy_plate']!;
    const arcaneRobes = EQUIPMENT_DEFS['arcane_robes']!;

    expect(heavyPlate.modifiers.ac).toBeGreaterThan(0);
    expect(heavyPlate.modifiers.magicDefense).toBeLessThan(0);
    expect(arcaneRobes.modifiers.magicDefense).toBeGreaterThan(0);
    expect(arcaneRobes.modifiers.ac).toBeLessThan(0);

    const fighter = createStarterCharacter({
      id: 'c1',
      ownerUid: 'u1',
      name: 'Bram',
      raceId: 'human',
      classId: 'fighter',
    });
    const baseStats = computeEffectiveStats(fighter);
    fighter.equipment.armor = 'heavy_plate';
    const plateStats = computeEffectiveStats(fighter);
    expect(plateStats.ac).toBeGreaterThan(baseStats.ac);
    expect(plateStats.magicDefense).toBeLessThan(baseStats.magicDefense);
  });

  it('filters personal equipment drops to class-eligible items', () => {
    const rng = createSeededRng(42);
    for (let i = 0; i < 30; i++) {
      const wizardDrop = rollClassMatchedEquipment('wizard', 'common', rng);
      expect(wizardDrop).not.toBeNull();
      expect(isEquipmentEligibleForClass(wizardDrop!, 'wizard')).toBe(true);

      const rogueDrop = rollClassMatchedEquipment('rogue', 'uncommon', rng);
      expect(rogueDrop).not.toBeNull();
      expect(isEquipmentEligibleForClass(rogueDrop!, 'rogue')).toBe(true);
    }
  });

  it('supports immutable personal inventory stack add/remove', () => {
    const inv = addItemToInventory([], 'minor_health_potion', 2);
    expect(inv).toEqual([{ itemId: 'minor_health_potion', quantity: 2 }]);
    const afterOne = removeItemFromInventory(inv, 'minor_health_potion', 1);
    expect(afterOne).toEqual([{ itemId: 'minor_health_potion', quantity: 1 }]);
    expect(removeItemFromInventory(afterOne!, 'minor_health_potion', 5)).toBeNull();
    const afterEmpty = removeItemFromInventory(afterOne!, 'minor_health_potion', 1);
    expect(afterEmpty).toEqual([]);
  });

  it('covers all 4 monster archetypes and difficulty ambush rates', () => {
    const archetypes = new Set(Object.values(MONSTER_DEFS).map((m) => m.archetype));
    expect(archetypes).toEqual(new Set(['armored', 'skirmisher', 'brute', 'caster']));

    expect(DIFFICULTY_CONFIGS.story.ambushChance).toBe(0.15);
    expect(DIFFICULTY_CONFIGS.normal.ambushChance).toBe(0.3);
    expect(DIFFICULTY_CONFIGS.hard.ambushChance).toBe(0.45);
    expect(DIFFICULTY_CONFIGS.nightmare.ambushChance).toBe(0.6);
  });

  it('drops gear modifiers and falls back to unarmed 1d4 when weapon and armor are unequipped', () => {
    const fighter = createStarterCharacter({
      id: 'f_unarmed',
      ownerUid: 'u1',
      name: 'Bram',
      raceId: 'human',
      classId: 'fighter',
    });
    const armed = computeEffectiveStats(fighter);
    fighter.equipment.weapon = null;
    fighter.equipment.armor = null;
    const bare = computeEffectiveStats(fighter);

    expect(bare.weaponDamageDice).toEqual({ count: 1, sides: 4 });
    expect(bare.weaponRange).toBe(1);
    expect(bare.weaponDamageKind).toBe('physical');
    expect(bare.attackBonus).toBeLessThan(armed.attackBonus);
    expect(bare.ac).toBeLessThan(armed.ac);
  });

  it('supports Tier 1-4 banding, class-matched tier drops, and buy/sell pricing', () => {
    expect(getPartyTier(1)).toBe(1);
    expect(getPartyTier(5)).toBe(1);
    expect(getPartyTier(6)).toBe(2);
    expect(getPartyTier(10)).toBe(2);
    expect(getPartyTier(11)).toBe(3);
    expect(getPartyTier(15)).toBe(3);
    expect(getPartyTier(16)).toBe(4);
    expect(getPartyTier(20)).toBe(4);

    const rng = createSeededRng(77);
    for (const tier of [1, 2, 3, 4] as const) {
      const drop = rollClassMatchedEquipment('fighter', 'common', rng, tier);
      expect(drop).not.toBeNull();
      expect(drop!.tier).toBe(tier);
      expect(isEquipmentEligibleForClass(drop!, 'fighter')).toBe(true);
    }

    const t1Price = getEquipmentPrice(EQUIPMENT_DEFS['iron_sword']!);
    const t4Price = getEquipmentPrice(EQUIPMENT_DEFS['sovereign_greatsword']!);
    expect(t4Price).toBeGreaterThan(t1Price);
    expect(getSellPrice(t1Price)).toBe(Math.floor(t1Price * 0.5));
    expect(getConsumablePrice(CONSUMABLE_DEFS['elixir_of_renewal']!)).toBeGreaterThan(
      getConsumablePrice(CONSUMABLE_DEFS['minor_health_potion']!),
    );
  });
});
