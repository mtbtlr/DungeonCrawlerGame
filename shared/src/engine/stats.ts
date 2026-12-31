import {
  CLASS_DEFS,
  getSignatureRankForLevel,
  LEVEL_XP_THRESHOLDS,
  MAX_LEVEL,
  PERK_MILESTONE_LEVELS,
} from '../data/classes.js';
import { RACE_DEFS } from '../data/races.js';
import {
  EQUIPMENT_DEFS,
  getPartyTier,
  isEquipmentEligibleForClass,
  STARTER_CONSUMABLES,
} from '../data/items.js';
import type {
  CharacterDoc,
  ClassId,
  HeroTraitId,
  RaceId,
  StatModifiers,
} from '../types/schema.js';

export interface EffectiveStats {
  maxHp: number;
  maxMp: number;
  attackBonus: number;
  magicBonus: number;
  ac: number;
  magicDefense: number;
  moveRange: number;
  defendMpRegen: number;
  skillCheckBonus: number;
  weaponRange: number;
  weaponDamageDice: { count: number; sides: number; flat?: number };
  weaponDamageKind: 'physical' | 'magic';
}

function addMods(target: StatModifiers, mod: StatModifiers | undefined): void {
  if (!mod) return;
  target.maxHp = (target.maxHp ?? 0) + (mod.maxHp ?? 0);
  target.maxMp = (target.maxMp ?? 0) + (mod.maxMp ?? 0);
  target.attackBonus = (target.attackBonus ?? 0) + (mod.attackBonus ?? 0);
  target.magicBonus = (target.magicBonus ?? 0) + (mod.magicBonus ?? 0);
  target.ac = (target.ac ?? 0) + (mod.ac ?? 0);
  target.magicDefense = (target.magicDefense ?? 0) + (mod.magicDefense ?? 0);
  target.moveRange = (target.moveRange ?? 0) + (mod.moveRange ?? 0);
  target.defendMpRegen = (target.defendMpRegen ?? 0) + (mod.defendMpRegen ?? 0);
  target.skillCheckBonus = (target.skillCheckBonus ?? 0) + (mod.skillCheckBonus ?? 0);
}

/** Computes effective stats from class, race, level, perks, and equipped gear. */
export function computeEffectiveStats(character: CharacterDoc): EffectiveStats {
  const cls = CLASS_DEFS[character.classId];
  const race = RACE_DEFS[character.raceId];
  const levelOffset = Math.max(0, character.level - 1);

  const mods: StatModifiers = {};
  addMods(mods, race.modifiers);

  for (const perkId of character.perks) {
    const perk = cls.perks.find((p) => p.id === perkId);
    addMods(mods, perk?.modifiers);
  }

  const weapon = character.equipment.weapon
    ? EQUIPMENT_DEFS[character.equipment.weapon]
    : undefined;
  const armor = character.equipment.armor
    ? EQUIPMENT_DEFS[character.equipment.armor]
    : undefined;
  const trinket = character.equipment.trinket
    ? EQUIPMENT_DEFS[character.equipment.trinket]
    : undefined;

  addMods(mods, weapon?.modifiers);
  addMods(mods, armor?.modifiers);
  addMods(mods, trinket?.modifiers);

  // Level scaling hits at Lv 3, 6, 9, 11, 13, 14, 17, 18 matching the 20-level design.
  const hitBonusFromLevel =
    (character.level >= 3 ? 1 : 0) +
    (character.level >= 9 ? 1 : 0) +
    (character.level >= 13 ? 1 : 0) +
    (character.level >= 17 ? 1 : 0);
  const defBonusFromLevel =
    (character.level >= 6 ? 1 : 0) + (character.level >= 14 ? 1 : 0);
  const defendRegenFromLevel = character.level >= 11 ? 1 : 0;

  return {
    maxHp: Math.max(10, cls.baseHp + levelOffset * cls.hpPerLevel + (mods.maxHp ?? 0)),
    maxMp: Math.max(2, cls.baseMp + levelOffset * cls.mpPerLevel + (mods.maxMp ?? 0)),
    attackBonus: cls.baseAttackBonus + hitBonusFromLevel + (mods.attackBonus ?? 0),
    magicBonus: cls.baseMagicBonus + hitBonusFromLevel + (mods.magicBonus ?? 0),
    ac: Math.max(8, cls.baseAc + defBonusFromLevel + (mods.ac ?? 0)),
    magicDefense: Math.max(8, cls.baseMagicDefense + defBonusFromLevel + (mods.magicDefense ?? 0)),
    moveRange: Math.max(2, cls.baseMove + (mods.moveRange ?? 0)),
    defendMpRegen: 1 + defendRegenFromLevel + (mods.defendMpRegen ?? 0),
    skillCheckBonus: (mods.skillCheckBonus ?? 0) + Math.floor(character.level / 2),
    weaponRange: weapon?.range ?? 1,
    weaponDamageDice: weapon?.damageDice ?? { count: 1, sides: 4 },
    weaponDamageKind: weapon?.damageKind ?? 'physical',
  };
}

export function createStarterCharacter(params: {
  id: string;
  ownerUid: string;
  name: string;
  raceId: RaceId;
  classId: ClassId;
  partyId?: string | null;
  startingGold?: number;
  appearance?: string;
  portraitDataUrl?: string;
  loreTrait?: HeroTraitId;
  loreHook?: string;
  createdAt?: string;
}): CharacterDoc {
  const cls = CLASS_DEFS[params.classId];
  const draft: CharacterDoc = {
    id: params.id,
    ownerUid: params.ownerUid,
    name: params.name.trim(),
    raceId: params.raceId,
    classId: params.classId,
    level: 1,
    xp: 0,
    maxHp: cls.baseHp,
    maxMp: cls.baseMp,
    currentHp: cls.baseHp,
    currentMp: cls.baseMp,
    perks: [],
    signatureRank: 0,
    equipment: {
      weapon: cls.starterWeaponId,
      armor: cls.starterArmorId,
      trinket: null,
    },
    inventory: STARTER_CONSUMABLES.map((s) => ({ ...s })),
    gold: params.startingGold ?? 20,
    partyId: params.partyId ?? null,
    relentlessUsedInDungeon: false,
    appearance: params.appearance?.trim() || undefined,
    portraitDataUrl: params.portraitDataUrl,
    loreTrait: params.loreTrait,
    loreHook: params.loreHook?.trim().slice(0, 120) || undefined,
    createdAt: params.createdAt ?? new Date().toISOString(),
  };
  const stats = computeEffectiveStats(draft);
  draft.maxHp = stats.maxHp;
  draft.maxMp = stats.maxMp;
  draft.currentHp = stats.maxHp;
  draft.currentMp = stats.maxMp;
  return draft;
}

export function getStarterGearForClassAndTier(
  classId: ClassId,
  tier: 1 | 2 | 3 | 4,
): { weapon: string; armor: string } {
  const cls = CLASS_DEFS[classId];
  const weapon = Object.values(EQUIPMENT_DEFS).find(
    (item) =>
      !item.unique &&
      item.slot === 'weapon' &&
      item.tier === tier &&
      isEquipmentEligibleForClass(item, classId),
  );
  const armor = Object.values(EQUIPMENT_DEFS).find(
    (item) =>
      !item.unique &&
      item.slot === 'armor' &&
      item.tier === tier &&
      isEquipmentEligibleForClass(item, classId),
  );
  return {
    weapon: weapon?.id ?? cls.starterWeaponId,
    armor: armor?.id ?? cls.starterArmorId,
  };
}

/**
 * Creates a character auto-matched to a party's current level (friend drop-in)
 * with matching XP, signature rank, tier-appropriate starter gear, and queued
 * perk milestone levels (Lv 4, 8, 12, 16) awaiting player selection.
 */
export function createCharacterAtLevel(params: {
  id: string;
  ownerUid: string;
  name: string;
  raceId: RaceId;
  classId: ClassId;
  targetLevel: number;
  partyId?: string | null;
  appearance?: string;
  portraitDataUrl?: string;
  createdAt?: string;
}): { character: CharacterDoc; pendingPerkLevels: number[] } {
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.round(params.targetLevel)));
  const tier = getPartyTier(level);
  const gear = getStarterGearForClassAndTier(params.classId, tier);
  const base = createStarterCharacter({
    id: params.id,
    ownerUid: params.ownerUid,
    name: params.name,
    raceId: params.raceId,
    classId: params.classId,
    partyId: params.partyId,
    appearance: params.appearance,
    portraitDataUrl: params.portraitDataUrl,
    createdAt: params.createdAt,
  });

  base.level = level;
  base.xp = LEVEL_XP_THRESHOLDS[level - 1] ?? 0;
  base.signatureRank = getSignatureRankForLevel(level);
  base.equipment = {
    weapon: gear.weapon,
    armor: gear.armor,
    trinket: null,
  };
  base.inventory =
    tier >= 3
      ? [
          { itemId: 'greater_health_potion', quantity: 2 },
          { itemId: 'greater_mana_vial', quantity: 1 },
          { itemId: 'elixir_of_renewal', quantity: 1 },
        ]
      : tier === 2
        ? [
            { itemId: 'greater_health_potion', quantity: 2 },
            { itemId: 'minor_mana_vial', quantity: 2 },
          ]
        : STARTER_CONSUMABLES.map((s) => ({ ...s }));
  base.gold = tier === 1 ? 20 : tier === 2 ? 75 : tier === 3 ? 160 : 300;

  const stats = computeEffectiveStats(base);
  base.maxHp = stats.maxHp;
  base.maxMp = stats.maxMp;
  base.currentHp = stats.maxHp;
  base.currentMp = stats.maxMp;

  const pendingPerkLevels = PERK_MILESTONE_LEVELS.filter((m) => m <= level);
  return { character: base, pendingPerkLevels };
}
