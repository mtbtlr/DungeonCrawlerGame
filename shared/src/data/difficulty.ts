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
