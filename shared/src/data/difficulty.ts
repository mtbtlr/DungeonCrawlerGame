import type { Difficulty } from '../types/schema.js';

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  description: string;
  enemyHpMultiplier: number;
  enemyAttackMod: number;
  enemyDefenseMod: number;
  enemyDamageMultiplier: number;
  skillDcMod: number;
  ambushChance: number; // Dungeon Rest ambush probability
  xpMultiplier: number;
  goldMultiplier: number;
}

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  story: {
    id: 'story',
    label: 'Story',
    description: 'Forgiving combat and low ambush risk for relaxed nights.',
    enemyHpMultiplier: 0.8,
    enemyAttackMod: -2,
    enemyDefenseMod: -2,
    enemyDamageMultiplier: 0.75,
    skillDcMod: -2,
    ambushChance: 0.15,
    xpMultiplier: 1.0,
    goldMultiplier: 1.0,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    description: 'Balanced tactical grid challenge.',
    enemyHpMultiplier: 1.0,
    enemyAttackMod: 0,
    enemyDefenseMod: 0,
    enemyDamageMultiplier: 1.0,
    skillDcMod: 0,
    ambushChance: 0.3,
    xpMultiplier: 1.0,
    goldMultiplier: 1.0,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    description: 'Tougher monsters, sharper telegraphs, bonus XP & gold.',
    enemyHpMultiplier: 1.25,
    enemyAttackMod: 2,
    enemyDefenseMod: 1,
    enemyDamageMultiplier: 1.2,
    skillDcMod: 2,
    ambushChance: 0.45,
    xpMultiplier: 1.25,
    goldMultiplier: 1.3,
  },
  nightmare: {
    id: 'nightmare',
    label: 'Nightmare',
    description: 'Lethal packs, brutal ambushes, maximum glory.',
    enemyHpMultiplier: 1.5,
    enemyAttackMod: 3,
    enemyDefenseMod: 2,
    enemyDamageMultiplier: 1.4,
    skillDcMod: 4,
    ambushChance: 0.6,
    xpMultiplier: 1.5,
    goldMultiplier: 1.6,
  },
};

export const DIFFICULTY_LIST: readonly DifficultyConfig[] = Object.values(DIFFICULTY_CONFIGS);

export interface BossPartyScale {
  hpMult: number;
  dmgMult: number;
  aoeMode: 'none' | 'periodic_3' | 'always';
  startingMinions: number;
  hasLegendary: boolean;
  maxReinforcements: number;
}

/** Scales Boss stats, AoE cadence, starting minions, and 4+ player 2nd actions by party size. */
export function getBossPartyScale(partySize: number): BossPartyScale {
  const n = Math.max(1, Math.floor(partySize));
  if (n <= 1) {
    return {
      hpMult: 0.6,
      dmgMult: 0.78,
      aoeMode: 'none',
      startingMinions: 0,
      hasLegendary: false,
      maxReinforcements: 0,
    };
  }
  if (n === 2) {
    return {
      hpMult: 0.78,
      dmgMult: 0.88,
      aoeMode: 'periodic_3',
      startingMinions: 0,
      hasLegendary: false,
      maxReinforcements: 0,
    };
  }
  if (n === 3) {
    return {
      hpMult: 1.0,
      dmgMult: 1.0,
      aoeMode: 'always',
      startingMinions: 1,
      hasLegendary: false,
      maxReinforcements: 0,
    };
  }
  if (n === 4) {
    return {
      hpMult: 1.18,
      dmgMult: 1.05,
      aoeMode: 'always',
      startingMinions: 1,
      hasLegendary: true,
      maxReinforcements: 1,
    };
  }
  if (n === 5) {
    return {
      hpMult: 1.38,
      dmgMult: 1.1,
      aoeMode: 'always',
      startingMinions: 2,
      hasLegendary: true,
      maxReinforcements: 2,
    };
  }
  return {
    hpMult: 1.55,
    dmgMult: 1.15,
    aoeMode: 'always',
    startingMinions: 2,
    hasLegendary: true,
    maxReinforcements: 2,
  };
}
