import {
  CLASS_DEFS,
  getLevelForXp,
  getSignatureRankForLevel,
  PERK_MILESTONE_LEVELS,
} from '../data/classes.js';
import { DIFFICULTY_CONFIGS } from '../data/difficulty.js';
import {
  addItemToInventory,
  CONSUMABLE_DEFS,
  getPartyTier,
  rollClassMatchedEquipment,
  rollConsumableDrop,
} from '../data/items.js';
import { MONSTER_DEFS } from '../data/monsters.js';
import type {
  AttackRollResult,
  CombatState,
  CombatUnit,
  CombatVictorySummary,
  LevelUpAward,
  PersonalLootAward,
} from '../types/combat.js';
import type {
  CharacterDoc,
  DamageKind,
  Difficulty,
  DungeonRoom,
  TileCoord,
} from '../types/schema.js';
import { defaultRng, type Rng } from './rng.js';
import { computeEffectiveStats } from './stats.js';

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function manhattanDistance(a: TileCoord, b: TileCoord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function getUnitEffectiveAttack(unit: CombatUnit): number {
  return (
    unit.attackBonus +
    unit.buffs.reduce((sum, b) => sum + (b.attackMod ?? 0), 0)
  );
}

export function getUnitEffectiveMagic(unit: CombatUnit): number {
  return (
    unit.magicBonus +
    unit.buffs.reduce((sum, b) => sum + (b.magicMod ?? 0), 0)
  );
}

export function getUnitEffectiveAc(unit: CombatUnit): number {
  return (
    unit.ac +
    (unit.isDefending ? 4 : 0) +
    unit.buffs.reduce((sum, b) => sum + (b.acMod ?? 0), 0)
  );
}

export function getUnitEffectiveMagicDef(unit: CombatUnit): number {
  return (
    unit.magicDefense +
    (unit.isDefending ? 2 : 0) +
    unit.buffs.reduce((sum, b) => sum + (b.magicDefMod ?? 0), 0)
  );
}

export function getUnitEffectiveMove(unit: CombatUnit): number {
  return Math.max(
    1,
    unit.moveRange + unit.buffs.reduce((sum, b) => sum + (b.moveMod ?? 0), 0),
  );
}

/** Bresenham line-of-sight check; perimeter walls & obstacles block sight. */
export function hasLineOfSight(
  from: TileCoord,
  to: TileCoord,
  obstacles: TileCoord[],
): boolean {
  const blocked = new Set(obstacles.map((o) => tileKey(o.x, o.y)));
  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (x0 !== x1 || y0 !== y1) {
    if (!(x0 === from.x && y0 === from.y) && blocked.has(tileKey(x0, y0))) {
      return false;
    }
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return true;
}

/** BFS returning reachable empty tiles within moveRange (plus current tile). */
export function getReachableTiles(
  unit: CombatUnit,
  state: Pick<CombatState, 'width' | 'height' | 'obstacles' | 'units'>,
  options?: { ignoreEnemyCollision?: boolean },
): TileCoord[] {
  const obstacleSet = new Set(state.obstacles.map((o) => tileKey(o.x, o.y)));
  const occupiedByOther = new Map<string, CombatUnit>();
  for (const other of Object.values(state.units)) {
    if (other.id === unit.id) continue;
    if (other.kind === 'enemy' && other.hp <= 0) continue;
    occupiedByOther.set(tileKey(other.x, other.y), other);
  }

  const moveRange = getUnitEffectiveMove(unit);
  const visited = new Map<string, number>();
  const queue: Array<{ x: number; y: number; dist: number }> = [
    { x: unit.x, y: unit.y, dist: 0 },
  ];
  visited.set(tileKey(unit.x, unit.y), 0);

  const reachable: TileCoord[] = [{ x: unit.x, y: unit.y }];
  const dirs: TileCoord[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.dist >= moveRange) continue;

    for (const d of dirs) {
      const nx = curr.x + d.x;
      const ny = curr.y + d.y;
      if (nx <= 0 || ny <= 0 || nx >= state.width - 1 || ny >= state.height - 1) continue;
      const key = tileKey(nx, ny);
      if (obstacleSet.has(key)) continue;
      if (visited.has(key)) continue;

      const occupant = occupiedByOther.get(key);
      const canPassThrough =
        !occupant ||
        (occupant.kind === 'hero' && occupant.kind === unit.kind) ||
        (options?.ignoreEnemyCollision && occupant.kind === 'enemy');

      if (!canPassThrough) continue;
      visited.set(key, curr.dist + 1);
      queue.push({ x: nx, y: ny, dist: curr.dist + 1 });

      const isOccupiedStop = occupant !== undefined;
      if (!isOccupiedStop) {
        reachable.push({ x: nx, y: ny });
      }
    }
  }

  return reachable;
}

/** Finds shortest path from unit tile to destination (respecting obstacles). */
export function findPath(
  from: TileCoord,
  to: TileCoord,
  width: number,
  height: number,
  obstacles: TileCoord[],
): TileCoord[] {
  if (from.x === to.x && from.y === to.y) return [from];
  const blocked = new Set(obstacles.map((o) => tileKey(o.x, o.y)));
  const cameFrom = new Map<string, TileCoord | null>();
  const startKey = tileKey(from.x, from.y);
  const goalKey = tileKey(to.x, to.y);
  cameFrom.set(startKey, null);
  const queue: TileCoord[] = [from];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (tileKey(curr.x, curr.y) === goalKey) break;
    for (const d of [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ]) {
      const nx = curr.x + d.x;
      const ny = curr.y + d.y;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nKey = tileKey(nx, ny);
      if (blocked.has(nKey) || cameFrom.has(nKey)) continue;
      cameFrom.set(nKey, curr);
      queue.push({ x: nx, y: ny });
    }
  }

  if (!cameFrom.has(goalKey)) return [from, to];
  const path: TileCoord[] = [];
  let cursor: TileCoord | null = to;
  while (cursor) {
    path.unshift(cursor);
    cursor = cameFrom.get(tileKey(cursor.x, cursor.y)) ?? null;
  }
  return path;
}

export function getAoeTiles(center: TileCoord, radius: number, width: number, height: number): TileCoord[] {
  const tiles: TileCoord[] = [];
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -radius; dy <= radius; dy++) {
      const x = center.x + dx;
      const y = center.y + dy;
      if (x > 0 && y > 0 && x < width - 1 && y < height - 1) {
        tiles.push({ x, y });
      }
    }
  }
  return tiles;
}

export function getValidEnemyTargets(
  attacker: CombatUnit,
  fromTile: TileCoord,
  range: number,
  state: Pick<CombatState, 'units' | 'obstacles'>,
): CombatUnit[] {
  return Object.values(state.units).filter((u) => {
    if (u.kind === attacker.kind) return false;
    if (u.hp <= 0 || u.isDowned) return false;
    const dist = manhattanDistance(fromTile, { x: u.x, y: u.y });
    if (dist > range) return false;
    if (range > 1 && !hasLineOfSight(fromTile, { x: u.x, y: u.y }, state.obstacles)) {
      return false;
    }
    return true;
  });
}

/** Deterministic d20 attack/magic roll vs AC or Magic Defense with Lucky & Nat 20/1 rules. */
export function rollAttack(params: {
  attacker: CombatUnit;
  defender: CombatUnit;
  damageKind: 'physical' | 'magic';
  damageDice: { count: number; sides: number; flat?: number };
  bonusDamage?: number;
  damageMultiplier?: number;
  rng: Rng;
}): AttackRollResult {
  const { attacker, defender, damageKind, damageDice, rng } = params;
  let rawD20 = rng.int(1, 20);
  let rerolledFromNat1: number | undefined;

  // Halfling Lucky passive: auto-reroll first Natural 1 per combat
  if (rawD20 === 1 && attacker.raceId === 'halfling' && !attacker.luckyUsedThisCombat) {
    rerolledFromNat1 = 1;
    attacker.luckyUsedThisCombat = true;
    rawD20 = rng.int(1, 20);
  }

  const markedBonus =
    defender.buffs.some((b) => b.markTarget) && attacker.kind === 'hero' ? 2 : 0;
  const modifier =
    (damageKind === 'magic' ? getUnitEffectiveMagic(attacker) : getUnitEffectiveAttack(attacker)) +
    markedBonus;
  const targetDefense =
    damageKind === 'magic'
      ? getUnitEffectiveMagicDef(defender)
      : getUnitEffectiveAc(defender);
  const defenseStat: 'AC' | 'Magic Defense' = damageKind === 'magic' ? 'Magic Defense' : 'AC';
  const total = rawD20 + modifier;

  const isCrit = rawD20 === 20;
  const isFumble = rawD20 === 1;
  const hit = isCrit || (!isFumble && total >= targetDefense);

  let damage = 0;
  if (hit) {
    const diceCount = isCrit ? damageDice.count * 2 : damageDice.count;
    const baseRoll = rng.rollDice(diceCount, damageDice.sides, damageDice.flat ?? 0).total;
    const rawDmg = baseRoll + (params.bonusDamage ?? 0);
    const scaled = Math.round(rawDmg * (params.damageMultiplier ?? 1));
    const mitigated = defender.isDefending ? Math.max(1, Math.floor(scaled * 0.7)) : Math.max(1, scaled);
    damage = mitigated;
  }

  return {
    attackerId: attacker.id,
    defenderId: defender.id,
    damageKind: damageKind as DamageKind,
    rawD20,
    rerolledFromNat1,
    modifier,
    total,
    targetDefense,
    defenseStat,
    hit,
    isCrit,
    isFumble,
    damage,
  };
}

/** Applies damage to a unit, honoring Half-Orc Relentless and hero Downed state. */
export function applyDamageWithRelentless(
  target: CombatUnit,
  damage: number,
): { triggeredRelentless: boolean; becameDowned: boolean; died: boolean } {
  const nextHp = target.hp - damage;
  if (nextHp > 0) {
    target.hp = nextHp;
    return { triggeredRelentless: false, becameDowned: false, died: false };
  }

  if (target.kind === 'hero' && target.raceId === 'half_orc' && !target.relentlessUsedInDungeon) {
    target.hp = 1;
    target.relentlessUsedInDungeon = true;
    return { triggeredRelentless: true, becameDowned: false, died: false };
  }

  target.hp = 0;
  if (target.kind === 'hero') {
    target.isDowned = true;
    return { triggeredRelentless: false, becameDowned: true, died: false };
  }
  return { triggeredRelentless: false, becameDowned: false, died: true };
}

/** Activates Defend stance (+AC/+MagDef, damage mitigation, MP regen incl. Dwarf bonus). */
export function applyDefend(unit: CombatUnit): { mpRestored: number } {
  unit.isDefending = true;
  const before = unit.mp;
  unit.mp = Math.min(unit.maxMp, unit.mp + unit.defendMpRegen);
  return { mpRestored: unit.mp - before };
}

/** Wizard Blood Tap: trade HP for MP in a dire situation. */
export function applyBloodTap(unit: CombatUnit, upgraded = false): { hpSpent: number; mpGained: number; ok: boolean } {
  const hpCost = upgraded ? 4 : 5;
  const mpGain = upgraded ? 5 : 4;
  if (unit.hp <= hpCost) {
    return { hpSpent: 0, mpGained: 0, ok: false };
  }
  unit.hp -= hpCost;
  const before = unit.mp;
  unit.mp = Math.min(unit.maxMp, unit.mp + mpGain);
  return { hpSpent: hpCost, mpGained: unit.mp - before, ok: true };
}

/** Applies healing (revives if canRevive and target is Downed). */
export function applyHeal(
  target: CombatUnit,
  amount: number,
  canRevive: boolean,
): { healed: number; revived: boolean } {
  if (target.isDowned && !canRevive) {
    return { healed: 0, revived: false };
  }
  const revived = target.isDowned && canRevive;
  if (revived) {
    target.isDowned = false;
  }
  const before = target.hp;
  target.hp = Math.min(target.maxHp, Math.max(0, target.hp) + amount);
  return { healed: target.hp - before, revived };
}

/** Builds initial CombatState with rolled Initiative order for turn-based combat. */
export function createCombatState(params: {
  room: DungeonRoom;
  characters: CharacterDoc[];
  difficulty: Difficulty;
  isAmbush: boolean;
  monsterIdsOverride?: string[];
  heroPositions?: Record<string, TileCoord>;
  rng?: Rng;
}): CombatState {
  const rng = params.rng ?? defaultRng;
  const diff = DIFFICULTY_CONFIGS[params.difficulty];
  const units: Record<string, CombatUnit> = {};

  params.characters.forEach((char, idx) => {
    const stats = computeEffectiveStats(char);
    const spawn =
      params.heroPositions?.[char.id] ??
      params.room.heroSpawns[idx] ?? {
        x: 2 + (idx % 2),
        y: Math.min(params.room.height - 2, 2 + Math.floor(idx / 2)),
      };
    const unitId = `hero:${char.id}`;
    units[unitId] = {
      id: unitId,
      kind: 'hero',
      name: char.name,
      characterId: char.id,
      classId: char.classId,
      raceId: char.raceId,
      initiative: rng.int(1, 20) + stats.moveRange,
      x: spawn.x,
      y: spawn.y,
      hp: Math.min(stats.maxHp, char.currentHp),
      maxHp: stats.maxHp,
      mp: Math.min(stats.maxMp, char.currentMp),
      maxMp: stats.maxMp,
      attackBonus: stats.attackBonus,
      magicBonus: stats.magicBonus,
      ac: stats.ac,
      magicDefense: stats.magicDefense,
      moveRange: stats.moveRange,
      defendMpRegen: stats.defendMpRegen,
      isDefending: false,
      isDowned: char.currentHp <= 0,
      luckyUsedThisCombat: false,
      relentlessUsedInDungeon: char.relentlessUsedInDungeon,
      buffs: [],
      damageDice: stats.weaponDamageDice,
      damageKind: stats.weaponDamageKind,
      attackRange: stats.weaponRange,
    };
  });

  const monsterList = params.monsterIdsOverride ?? params.room.monsterIds;
  for (let i = 0; i < monsterList.length; i++) {
    const mId = monsterList[i]!;
    const def = MONSTER_DEFS[mId] ?? MONSTER_DEFS['goblin_scout']!;
    const spawn = params.room.enemySpawns[i] ?? {
      x: Math.max(1, params.room.width - 3 - (i % 2)),
      y: Math.min(params.room.height - 2, 2 + i),
    };
    const unitId = `enemy:${i}:${def.id}`;
    const scaledHp = Math.max(6, Math.round(def.hp * diff.enemyHpMultiplier));
    units[unitId] = {
      id: unitId,
      kind: 'enemy',
      name: monsterList.filter((id) => id === mId).length > 1 ? `${def.name} ${i + 1}` : def.name,
      monsterId: def.id,
      archetype: def.archetype,
      isBoss: def.isBoss,
      initiative: rng.int(1, 20) + def.moveRange,
      x: spawn.x,
      y: spawn.y,
      hp: scaledHp,
      maxHp: scaledHp,
      mp: 0,
      maxMp: 0,
      attackBonus: def.attackBonus + diff.enemyAttackMod,
      magicBonus: def.magicBonus + diff.enemyAttackMod,
      ac: Math.max(8, def.ac + diff.enemyDefenseMod),
      magicDefense: Math.max(8, def.magicDefense + diff.enemyDefenseMod),
      moveRange: def.moveRange,
      defendMpRegen: 0,
      isDefending: false,
      isDowned: false,
      luckyUsedThisCombat: false,
      relentlessUsedInDungeon: false,
      buffs: [],
      xpReward: Math.round(def.xpReward * diff.xpMultiplier),
      goldReward: Math.round(def.goldReward * diff.goldMultiplier),
      damageDice: def.damageDice,
      damageKind: def.damageKind,
      attackRange: def.attackRange,
      aoeRadius: def.aoeRadius,
    };
  }

  // Highest initiative goes first; heroes win ties
  const initiativeOrder = Object.values(units)
    .sort((a, b) => {
      if (b.initiative !== a.initiative) return b.initiative - a.initiative;
      if (a.kind !== b.kind) return a.kind === 'hero' ? -1 : 1;
      return a.id.localeCompare(b.id);
    })
    .map((u) => u.id);

  // Skip any initially Downed heroes at turn 0
  let activeTurnIndex = 0;
  for (let i = 0; i < initiativeOrder.length; i++) {
    const u = units[initiativeOrder[i]!];
    if (u && u.hp > 0 && !u.isDowned) {
      activeTurnIndex = i;
      break;
    }
  }
  const activeUnitId = initiativeOrder[activeTurnIndex] ?? null;
  const activeUnit = activeUnitId ? units[activeUnitId] : undefined;

  return {
    roomId: params.room.id,
    round: 1,
    phase: activeUnit?.kind === 'enemy' ? 'enemy_turn' : 'player_turn',
    width: params.room.width,
    height: params.room.height,
    obstacles: params.room.obstacles.map((o) => ({ ...o })),
    units,
    initiativeOrder,
    activeTurnIndex,
    activeUnitId,
    hasMovedThisTurn: false,
    bloodTapUsedThisTurn: false,
    isAmbush: params.isAmbush,
    isBossFight: params.room.roomType === 'boss' && !params.isAmbush,
    victorySummary: null,
  };
}

/**
 * Applies equal shared party XP, immediate post-fight celebratory ~25% HP/MP level-up boost,
 * and class-matched personal drops. Non-leveling heroes preserve exact combat HP/MP (no auto-heal).
 */
export function applyPostFightRewards(params: {
  state: CombatState;
  characters: Record<string, CharacterDoc>;
  difficulty: Difficulty;
  rng: Rng;
}): CombatVictorySummary {
  const diff = DIFFICULTY_CONFIGS[params.difficulty];
  const defeatedEnemies = Object.values(params.state.units).filter((u) => u.kind === 'enemy');
  const totalXp = defeatedEnemies.reduce((sum, e) => sum + (e.xpReward ?? 45), 0);
  const totalGold = defeatedEnemies.reduce((sum, e) => sum + (e.goldReward ?? 10), 0);

  const heroUnits = Object.values(params.state.units).filter((u) => u.kind === 'hero' && u.characterId);
  const xpAwardedEach = Math.max(20, Math.round(totalXp / Math.max(1, heroUnits.length)));
  const goldEach = Math.max(5, Math.round((totalGold * diff.goldMultiplier) / Math.max(1, heroUnits.length)));

  const lootAwards: PersonalLootAward[] = [];
  const levelUps: LevelUpAward[] = [];

  for (const unit of heroUnits) {
    const char = unit.characterId ? params.characters[unit.characterId] : undefined;
    if (!char) continue;

    // Preserve exact remaining HP/MP (NO automatic inter-room healing!)
    char.currentHp = unit.isDowned ? 0 : unit.hp;
    char.currentMp = unit.mp;
    char.relentlessUsedInDungeon = unit.relentlessUsedInDungeon;

    // Award shared XP & check immediate level-up
    const prevLevel = char.level;
    const prevMaxHp = char.maxHp;
    const prevMaxMp = char.maxMp;
    char.xp += xpAwardedEach;
    const nextLevel = getLevelForXp(char.xp);

    if (nextLevel > prevLevel) {
      char.level = nextLevel;
      const nextSigRank = getSignatureRankForLevel(nextLevel);
      const signatureUpgraded = nextSigRank > char.signatureRank;
      char.signatureRank = Math.max(char.signatureRank, nextSigRank);
      const nextStats = computeEffectiveStats(char);
      char.maxHp = nextStats.maxHp;
      char.maxMp = nextStats.maxMp;

      const maxHpGain = Math.max(0, char.maxHp - prevMaxHp);
      const maxMpGain = Math.max(0, char.maxMp - prevMaxMp);
      const hpBoost = Math.ceil(char.maxHp * 0.25) + maxHpGain;
      const mpBoost = Math.ceil(char.maxMp * 0.25) + maxMpGain;

      const beforeHp = char.currentHp;
      const beforeMp = char.currentMp;
      char.currentHp = Math.min(char.maxHp, char.currentHp + hpBoost);
      char.currentMp = Math.min(char.maxMp, char.currentMp + mpBoost);

      const cls = CLASS_DEFS[char.classId];
      const unlockedAbilityIds = cls.abilities
        .filter((a) => a.unlockLevel > prevLevel && a.unlockLevel <= nextLevel)
        .map((a) => a.id);

      const crossedPerkLevels = PERK_MILESTONE_LEVELS.filter(
        (m) => prevLevel < m && nextLevel >= m,
      );
      const needsPerkChoice = crossedPerkLevels.length > 0;
      const firstPerkLevel = crossedPerkLevels[0];
      const perkOptions =
        firstPerkLevel !== undefined
          ? cls.perks
              .filter((p) => p.levelRequired === firstPerkLevel)
              .map((p) => ({ id: p.id, name: p.name, description: p.description }))
          : undefined;

      levelUps.push({
        characterId: char.id,
        previousLevel: prevLevel,
        newLevel: nextLevel,
        maxHpGain,
        maxMpGain,
        hpRestored: char.currentHp - beforeHp,
        mpRestored: char.currentMp - beforeMp,
        unlockedAbilityIds,
        needsPerkChoice,
        pendingPerkLevels: crossedPerkLevels,
        perkOptions,
        signatureUpgraded,
      });
    }

    // Class-matched & tier-matched personal loot drop
    const heroTier = getPartyTier(char.level);
    char.gold += goldEach;
    const equipmentIds: string[] = [];
    const dropConsumable = rollConsumableDrop(params.rng, heroTier);
    char.inventory = addItemToInventory(char.inventory, dropConsumable.id, 1);
    const consumables = [{ itemId: dropConsumable.id, quantity: 1 }];

    if (params.state.isBossFight || params.rng.next() < 0.6) {
      const equipDrop = rollClassMatchedEquipment(
        char.classId,
        params.state.isBossFight ? 'uncommon' : 'common',
        params.rng,
        heroTier,
      );
      if (equipDrop) {
        equipmentIds.push(equipDrop.id);
        // Auto-track equipment inside inventory as a quantity-1 item stack so players can equip it
        char.inventory = addItemToInventory(char.inventory, `equip:${equipDrop.id}`, 1);
      }
    }

    lootAwards.push({
      characterId: char.id,
      gold: goldEach,
      equipmentIds,
      consumables,
    });
  }

  return {
    xpAwardedEach,
    lootAwards,
    levelUps,
    isBossVictory: params.state.isBossFight,
  };
}

export function getConsumableDef(itemId: string) {
  return CONSUMABLE_DEFS[itemId];
}
