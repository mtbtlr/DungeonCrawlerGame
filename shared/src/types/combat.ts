import type {
  ClassId,
  DamageKind,
  ItemStack,
  MonsterArchetype,
  RaceId,
  TileCoord,
} from './schema.js';

export type CombatPhase = 'player_turn' | 'enemy_turn' | 'victory' | 'wipe';

export interface ActiveBuff {
  id: string;
  name: string;
  sourceId: string;
  remainingRounds: number;
  attackMod?: number;
  magicMod?: number;
  acMod?: number;
  magicDefMod?: number;
  moveMod?: number;
  markTarget?: boolean;
}

export interface CombatUnit {
  id: string;
  kind: 'hero' | 'enemy';
  name: string;
  characterId?: string;
  classId?: ClassId;
  raceId?: RaceId;
  monsterId?: string;
  archetype?: MonsterArchetype;
  isBoss?: boolean;
  initiative: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  attackBonus: number;
  magicBonus: number;
  ac: number;
  magicDefense: number;
  moveRange: number;
  defendMpRegen: number;
  isDefending: boolean;
  isDowned: boolean;
  luckyUsedThisCombat: boolean;
  relentlessUsedInDungeon: boolean;
  tauntedByUnitId?: string;
  buffs: ActiveBuff[];
  xpReward?: number;
  goldReward?: number;
  damageDice?: { count: number; sides: number; flat?: number };
  damageKind?: 'physical' | 'magic';
  attackRange?: number;
  aoeRadius?: number;
}

export type PlannedActionKind = 'attack' | 'defend' | 'ability' | 'item';

export interface PersonalLootAward {
  characterId: string;
  gold: number;
  equipmentIds: string[];
  consumables: ItemStack[];
}

export interface LevelUpAward {
  characterId: string;
  previousLevel: number;
  newLevel: number;
  maxHpGain: number;
  maxMpGain: number;
  hpRestored: number;
  mpRestored: number;
  unlockedAbilityIds: string[];
  needsPerkChoice: boolean;
  pendingPerkLevels?: number[];
  perkOptions?: Array<{ id: string; name: string; description: string }>;
  signatureUpgraded: boolean;
}

export interface CombatVictorySummary {
  xpAwardedEach: number;
  lootAwards: PersonalLootAward[];
  levelUps: LevelUpAward[];
  isBossVictory: boolean;
}

export interface AttackRollResult {
  attackerId: string;
  defenderId: string;
  damageKind: DamageKind;
  rawD20: number;
  rerolledFromNat1?: number;
  modifier: number;
  total: number;
  targetDefense: number;
  defenseStat: 'AC' | 'Magic Defense';
  hit: boolean;
  isGlancing?: boolean;
  isCrit: boolean;
  isFumble: boolean;
  damage: number;
  armorMitigated?: number;
  mitigationPercent?: number;
  penetrationBonus?: number;
  closeQuartersPenalty?: number;
}

export type CombatVfxKind =
  | 'slash'
  | 'arrow'
  | 'fire'
  | 'ice'
  | 'arcane'
  | 'holy'
  | 'aoe';

export interface CombatActionEvent {
  id: string;
  kind: 'defend' | 'move' | 'attack' | 'ability' | 'item' | 'heal' | 'enemy_attack' | 'buff';
  actorId: string;
  targetId?: string;
  abilityId?: string;
  runeName?: string;
  from?: TileCoord;
  to?: TileCoord;
  label: string;
  hit?: boolean;
  isCrit?: boolean;
  isFumble?: boolean;
  damage?: number;
  heal?: number;
  mpDelta?: number;
  damageKind?: DamageKind;
  vfxKind?: CombatVfxKind;
  targetDefeated?: boolean;
  aoeTiles?: TileCoord[];
  durationMs: number;
}

export interface CombatState {
  roomId: string;
  round: number;
  phase: CombatPhase;
  width: number;
  height: number;
  obstacles: TileCoord[];
  units: Record<string, CombatUnit>;
  initiativeOrder: string[];
  activeTurnIndex: number;
  activeUnitId: string | null;
  hasMovedThisTurn: boolean;
  bloodTapUsedThisTurn: boolean;
  isAmbush: boolean;
  isBossFight: boolean;
  partySize?: number;
  heroesActedThisRound?: number;
  bossLegendaryUsedThisRound?: boolean;
  bossReinforcementsCalled?: number;
  victorySummary: CombatVictorySummary | null;
}
