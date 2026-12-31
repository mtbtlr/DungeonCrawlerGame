import { z } from 'zod';

export type Difficulty = 'story' | 'normal' | 'hard' | 'nightmare';
export type SessionDurationMinutes = 30 | 60 | 120 | 240 | 0; // 0 = multiday
export type MvpDurationMinutes = 30 | 60;

export type RaceId = 'human' | 'elf' | 'dwarf' | 'halfling' | 'half_orc';

export type ClassId =
  | 'fighter'
  | 'berserker'
  | 'paladin'
  | 'rogue'
  | 'ranger'
  | 'wizard'
  | 'white_wizard';

export type EquipmentSlot = 'weapon' | 'armor' | 'trinket';
export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'mythic';
export type MonsterArchetype = 'armored' | 'skirmisher' | 'brute' | 'caster';

export type AbilityTargetType =
  | 'self'
  | 'ally'
  | 'ally_or_self'
  | 'downed_ally'
  | 'enemy'
  | 'tile_aoe'
  | 'adjacent_enemies'
  | 'party';

export type DamageKind = 'physical' | 'magic' | 'heal' | 'buff' | 'utility';

export interface StatModifiers {
  maxHp?: number;
  maxMp?: number;
  attackBonus?: number;
  magicBonus?: number;
  ac?: number;
  magicDefense?: number;
  moveRange?: number;
  defendMpRegen?: number;
  skillCheckBonus?: number;
}

export interface AbilityDef {
  id: string;
  name: string;
  description: string;
  mpCost: number;
  hpCost?: number;
  kind: DamageKind;
  targetType: AbilityTargetType;
  range: number; // Chebyshev tiles (0 = self; 1 = 8-way melee)
  dashRange?: number; // Optional gap-closer dash distance in tiles before melee strike
  aoeRadius?: number; // 1 = 3x3
  damageDice?: { count: number; sides: number; flat?: number };
  healDice?: { count: number; sides: number; flat?: number };
  unlockLevel: number;
  isSignature?: boolean;
  isUniversal?: boolean;
  canRevive?: boolean;
  buff?: {
    id: string;
    name: string;
    durationRounds: number;
    attackMod?: number;
    magicMod?: number;
    acMod?: number;
    magicDefMod?: number;
    moveMod?: number;
    markTarget?: boolean;
  };
  grantsMp?: number;
  twinable?: boolean;
  tauntRadius?: number;
  ignoresEnemyCollision?: boolean;
}

export interface PerkDef {
  id: string;
  name: string;
  description: string;
  levelRequired: number; // 4, 8, 12, 16 on 20-level schema
  modifiers: StatModifiers;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  roleSummary: string;
  baseHp: number;
  baseMp: number;
  hpPerLevel: number;
  mpPerLevel: number;
  baseAttackBonus: number;
  baseMagicBonus: number;
  baseAc: number;
  baseMagicDefense: number;
  baseMove: number;
  signatureAbilityId: string;
  signatureUpgradeLevel5Description: string;
  starterWeaponId: string;
  starterArmorId: string;
  abilities: AbilityDef[];
  perks: PerkDef[]; // Lv 4 choices in MVP; schema supports Lv 4/8/12/16
}

export interface RaceDef {
  id: RaceId;
  name: string;
  statSummary: string;
  passiveId: 'adaptable' | 'fleet_footed' | 'iron_resolve' | 'lucky' | 'relentless';
  passiveName: string;
  passiveDescription: string;
  modifiers: StatModifiers;
}

export interface EquipmentItemDef {
  id: string;
  name: string;
  slot: EquipmentSlot;
  rarity: ItemRarity;
  tier: 1 | 2 | 3 | 4;
  allowedClasses?: ClassId[];
  unique?: boolean;
  description: string;
  range?: number; // weapons
  damageDice?: { count: number; sides: number; flat?: number };
  damageKind?: 'physical' | 'magic';
  modifiers: StatModifiers;
}

export interface ConsumableItemDef {
  id: string;
  name: string;
  description: string;
  rarity: ItemRarity;
  healHp?: number;
  restoreMp?: number;
  revive?: boolean;
  clearDebuffs?: boolean;
  aoeDamageDice?: { count: number; sides: number; flat?: number };
  acBonusRounds?: { acMod: number; rounds: number };
  range: number;
  targetType: 'self' | 'ally_or_self' | 'downed_ally' | 'tile_aoe';
}

export interface ItemStack {
  itemId: string;
  quantity: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string | null;
  isGuest: boolean;
  authProvider: 'google' | 'password' | 'anonymous' | 'dev';
  createdAt: string;
}

export interface CharacterEquipment {
  weapon: string | null;
  armor: string | null;
  trinket: string | null;
}

export type HeroTraitId =
  | 'oathbound'
  | 'exiled_scholar'
  | 'grudge_bearer'
  | 'reluctant_hero'
  | 'relic_hunter'
  | 'disgraced_noble';

export type PartyBondId =
  | 'break_the_curse'
  | 'fallen_guild'
  | 'bounty_hunters'
  | 'border_wardens'
  | 'ai_surprise';

export type DilemmaEffectTag =
  | 'boon'
  | 'gold'
  | 'clue'
  | 'nemesis_anger'
  | 'heal'
  | 'risk_trap';

export interface DilemmaChoice {
  id: string;
  label: string;
  summary: string;
  effectTag: DilemmaEffectTag;
}

export interface RoomDilemma {
  id: string;
  title: string;
  prompt: string;
  choices: DilemmaChoice[];
}

export interface ActiveDilemma {
  id: string;
  roomId: string;
  roomName: string;
  title: string;
  prompt: string;
  choices: DilemmaChoice[];
  initiatorCharacterId: string;
  initiatorName: string;
  votes: Record<string, string>; // characterId -> choiceId
  expiresAt: number;
}

export interface DilemmaRecord {
  id: string;
  roomName: string;
  title: string;
  chosenLabel: string;
  consequence: string;
  timestamp: string;
}

export interface ChronicleEntry {
  id: string;
  timestamp: string;
  kind: 'origin' | 'dilemma' | 'clue' | 'brawl' | 'quest' | 'boss' | 'nemesis';
  title: string;
  summary: string;
}

export interface StoryClue {
  id: string;
  text: string;
  targetQuestId?: string;
  advancesNemesis?: boolean;
  source: 'town_npc' | 'story_room' | 'brawl' | 'dungeon';
  createdAt: string;
}

export interface UniqueRelicReward {
  equipmentId: string;
  name: string;
  description: string;
  slot: EquipmentSlot;
  rarity: ItemRarity;
  tier: 1 | 2 | 3 | 4;
}

export interface CampaignNemesis {
  id: string;
  name: string;
  title: string;
  motive: string;
  scheme: string;
  biomeId: BiomeId;
  tier: 1 | 2 | 3 | 4;
  trailProgress: number;
  trailThreshold: number;
  arcNumber: number;
  defeatedCount: number;
  lastReaction?: string;
}

export interface CampaignStoryState {
  nemesis: CampaignNemesis;
  activeClues: StoryClue[];
  decisions: DilemmaRecord[];
  chronicle: ChronicleEntry[];
  unlockedRelics: string[];
  specialQuests: QuestOffer[];
}

export type TownNpcAttitude = 'rumors' | 'press' | 'bribe' | 'provoke' | 'drink';
export type TownNpcOutcome = 'none' | 'clue' | 'quest' | 'brawl';

export interface TownNpc {
  id: string;
  name: string;
  role: string;
  archetype: 'innkeeper' | 'informant' | 'mercenary' | 'archivist' | 'fence';
  greeting: string;
  personality: string;
  exchangesUsed: number;
  maxExchanges: number;
  lastReply?: string;
  lastOutcome?: TownNpcOutcome;
}

export interface ActiveTownDialogue {
  npcId: string;
  npcName: string;
  npcRole: string;
  phase: 'idle' | 'lead_recording' | 'react_window' | 'react_recording' | 'resolving' | 'resolved';
  lead: {
    characterId: string;
    characterName: string;
    text: string;
    attitude?: TownNpcAttitude;
  } | null;
  reactorCharacterId: string | null;
  reactorCharacterName: string | null;
  reactor: {
    characterId: string;
    characterName: string;
    text: string;
  } | null;
  windowExpiresAt: number | null;
  lastReply?: string;
  lastOutcome?: TownNpcOutcome;
  outcomeSummary?: string;
}

/** Forward-compatible Levels 1-20 character record persisted in Firestore. */
export interface CharacterDoc {
  id: string;
  ownerUid: string;
  name: string;
  raceId: RaceId;
  classId: ClassId;
  level: number; // 1..20
  xp: number;
  maxHp: number;
  maxMp: number;
  currentHp: number;
  currentMp: number;
  perks: string[];
  signatureRank: number; // 0..4
  equipment: CharacterEquipment;
  inventory: ItemStack[];
  gold: number;
  partyId: string | null;
  relentlessUsedInDungeon: boolean;
  appearance?: string;
  portraitDataUrl?: string;
  loreTrait?: HeroTraitId;
  loreHook?: string;
  createdAt: string;
}

export interface PartyDoc {
  id: string;
  name: string;
  originStory: string;
  partyBond?: PartyBondId;
  partyHook?: string;
  storyState?: CampaignStoryState;
  memberIds: string[];
  memberUids?: string[];
  difficulty: Difficulty;
  campaignLog: string[];
  completedDungeons?: number;
  tier?: 1 | 2 | 3 | 4;
  townState: {
    unlocked: boolean;
    shopSeed?: string;
  };
  updatedAt: string;
}

export type SessionStatus =
  | 'pairing'
  | 'lobby'
  | 'loading'
  | 'origin'
  | 'exploring'
  | 'combat'
  | 'town'
  | 'paused'
  | 'victory'
  | 'wipe'
  | 'ended';

export interface ShopListing {
  listingId: string;
  itemKind: 'equipment' | 'consumable';
  itemId: string;
  name: string;
  description: string;
  price: number;
  rarity: ItemRarity;
  slot?: EquipmentSlot;
  tier?: 1 | 2 | 3 | 4;
}

export const BiomeIdSchema = z.enum([
  'sunken_crypt',
  'lava_vault',
  'frozen_sanctum',
  'mossy_ruins',
  'astral_spire',
]);
export type BiomeId = z.infer<typeof BiomeIdSchema>;
export type ArenaBiomeId = BiomeId | 'tavern_brawl';

export interface QuestOffer {
  id: string;
  title: string;
  hook: string;
  biome: string;
  biomeId: BiomeId;
  tier: 1 | 2 | 3 | 4;
  recommendedDuration: SessionDurationMinutes;
  difficulty: Difficulty;
  bossTeaser: string;
  isSpecial?: boolean;
  isNemesisShowdown?: boolean;
  uniqueReward?: UniqueRelicReward;
  clues?: string[];
  sourceNpcName?: string;
}

export interface TownState {
  shopSeed: string;
  tier: 1 | 2 | 3 | 4;
  quests: QuestOffer[];
  selectedQuestId: string | null;
  selectedDuration: SessionDurationMinutes;
  selectedDifficulty: Difficulty;
  marketByCharacterId: Record<string, ShopListing[]>;
  innRested: boolean;
  npcs?: TownNpc[];
  brawlUsed?: boolean;
  activeDialogue?: ActiveTownDialogue | null;
}

export interface SavedPartySummary {
  partyId: string;
  name: string;
  tier: 1 | 2 | 3 | 4;
  averageLevel: number;
  memberCount: number;
  completedDungeons: number;
  updatedAt: string;
  difficulty: Difficulty;
}

export interface PausedSessionSummary {
  sessionId: string;
  roomCode: string;
  partyId: string | null;
  partyName: string;
  dungeonTitle: string | null;
  pausedFromStatus: SessionStatus;
  difficulty: Difficulty;
  targetDurationMinutes: SessionDurationMinutes;
  elapsedSeconds: number;
  updatedAt: string;
}

export interface TileCoord {
  x: number;
  y: number;
}

export type DoorDirection = 'north' | 'south' | 'east' | 'west';

export type DungeonRoomType =
  | 'entry'
  | 'combat'
  | 'puzzle'
  | 'treasure'
  | 'trap'
  | 'story'
  | 'boss';

export interface RoomTrap {
  name: string;
  description: string;
  stat: 'perception' | 'dexterity' | 'arcana';
  dc: number;
  damageDice: { count: number; sides: number; flat?: number };
  disarmed: boolean;
  triggered: boolean;
}

export interface DungeonProp {
  id: string;
  kind: 'chest' | 'altar' | 'lever' | 'statue' | 'torch' | 'rubble' | 'table' | 'barrel';
  label: string;
  x: number;
  y: number;
  interacted: boolean;
  description?: string;
}

export interface DungeonDoor {
  id: string;
  targetRoomId: string;
  direction?: DoorDirection;
  label: string;
  x: number;
  y: number;
  locked: boolean;
}

export interface DungeonRoom {
  id: string;
  name: string;
  index: number;
  roomType: DungeonRoomType;
  gridX?: number;
  gridY?: number;
  width: number; // 18..22
  height: number; // 12..14
  obstacles: TileCoord[];
  props: DungeonProp[];
  doors: DungeonDoor[];
  heroSpawns: TileCoord[];
  enemySpawns: TileCoord[];
  monsterIds: string[];
  cleared: boolean;
  visited: boolean;
  inspected: boolean;
  looted: boolean;
  trap?: RoomTrap;
  storyBeat?: string;
  storyDiscovered?: boolean;
  dilemma?: RoomDilemma;
  transitionStory?: string;
  description: string;
}

export interface DungeonGraph {
  id: string;
  title: string;
  biome?: ArenaBiomeId;
  storyline?: string;
  questObjective?: string;
  dungeonLore?: string;
  targetDurationMinutes: SessionDurationMinutes;
  difficulty: Difficulty;
  rooms: Record<string, DungeonRoom>;
  roomOrder: string[];
  startRoomId: string;
  bossRoomId: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  kind: 'system' | 'narration' | 'voice' | 'roll' | 'combat' | 'loot' | 'level_up';
  speaker?: string;
  text: string;
}

export const DifficultySchema = z.enum(['story', 'normal', 'hard', 'nightmare']);
export const MvpDurationSchema = z.union([z.literal(30), z.literal(60)]);
export const SessionDurationSchema = z.union([
  z.literal(30),
  z.literal(60),
  z.literal(120),
  z.literal(240),
  z.literal(0),
]);
export const RaceIdSchema = z.enum(['human', 'elf', 'dwarf', 'halfling', 'half_orc']);
export const ClassIdSchema = z.enum([
  'fighter',
  'berserker',
  'paladin',
  'rogue',
  'ranger',
  'wizard',
  'white_wizard',
]);
