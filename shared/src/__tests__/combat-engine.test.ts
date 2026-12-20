import { describe, expect, it } from 'vitest';
import {
  applyBloodTap,
  applyDamageWithRelentless,
  applyDefend,
  applyHeal,
  applyPostFightRewards,
  createCharacterAtLevel,
  createCombatState,
  createSeededRng,
  createStarterCharacter,
  EQUIPMENT_DEFS,
  generateDungeonGraph,
  getAbilityDef,
  getReachableTiles,
  getValidEnemyTargets,
  rollAttack,
  type Rng,
} from '../index.js';

function fixedRng(seq: number[]): Rng {
  let idx = 0;
  const pull = () => {
    const v = seq[idx % seq.length] ?? 10;
    idx++;
    return v;
  };
  return {
    next: () => 0.1,
    int: () => pull(),
    rollDice: (count, _sides, flat = 0) => {
      const rolls = Array.from({ length: count }, () => pull());
      return { rolls, total: rolls.reduce((a, b) => a + b, 0) + flat };
    },
  };
}

describe('Deterministic Combat Engine', () => {
  it('rolls physical vs AC and offensive magic vs Magic Defense', () => {
    const wizard = createStarterCharacter({
      id: 'w1',
      ownerUid: 'u1',
      name: 'Lyra',
      raceId: 'elf',
      classId: 'wizard',
    });
    const room = generateDungeonGraph(30, 'normal', createSeededRng(1), 1).rooms['room_1']!;
    room.monsterIds = ['skeleton_guard']; // High AC 16, low Magic Defense 9
    const state = createCombatState({
      room,
      characters: [wizard],
      difficulty: 'normal',
      isAmbush: false,
    });
    const hero = state.units['hero:w1']!;
    const skel = Object.values(state.units).find((u) => u.kind === 'enemy')!;

    const phys = rollAttack({
      attacker: hero,
      defender: skel,
      damageKind: 'physical',
      damageDice: { count: 1, sides: 6 },
      rng: fixedRng([6]), // 6 + 2 = 8 < AC 16 -> miss
    });
    expect(phys.hit).toBe(false);
    expect(phys.defenseStat).toBe('AC');

    const mag = rollAttack({
      attacker: hero,
      defender: skel,
      damageKind: 'magic',
      damageDice: { count: 1, sides: 8, flat: 3 },
      rng: fixedRng([6]), // 6 + 6 = 12 >= MagDef 9 -> hit!
    });
    expect(mag.hit).toBe(true);
    expect(mag.defenseStat).toBe('Magic Defense');
    expect(mag.damage).toBeGreaterThan(0);
  });

  it('triggers Halfling Lucky reroll on first Natural 1 and Natural 20 double dice crit', () => {
    const halfling = createStarterCharacter({
      id: 'h1',
      ownerUid: 'u1',
      name: 'Pip',
      raceId: 'halfling',
      classId: 'rogue',
    });
    const room = generateDungeonGraph(30, 'normal', createSeededRng(2), 1).rooms['room_1']!;
    room.monsterIds = ['goblin_scout'];
    const state = createCombatState({
      room,
      characters: [halfling],
      difficulty: 'normal',
      isAmbush: false,
    });
    const hero = state.units['hero:h1']!;
    const gob = Object.values(state.units).find((u) => u.kind === 'enemy')!;

    const lucky = rollAttack({
      attacker: hero,
      defender: gob,
      damageKind: 'physical',
      damageDice: { count: 1, sides: 6 },
      rng: fixedRng([1, 15, 4]), // First d20=1 -> reroll=15 -> hit!
    });
    expect(lucky.rerolledFromNat1).toBe(1);
    expect(lucky.rawD20).toBe(15);
    expect(lucky.hit).toBe(true);
    expect(hero.luckyUsedThisCombat).toBe(true);

    const crit = rollAttack({
      attacker: hero,
      defender: gob,
      damageKind: 'physical',
      damageDice: { count: 1, sides: 6, flat: 1 },
      rng: fixedRng([20, 4, 5]), // Nat 20 -> rolls 2d6 + 1 = 10
    });
    expect(crit.isCrit).toBe(true);
    expect(crit.hit).toBe(true);
    expect(crit.damage).toBe(10);
  });

  it('grants Dwarf extra MP regen on Defend and supports Wizard Blood Tap', () => {
    const dwarf = createStarterCharacter({
      id: 'd1',
      ownerUid: 'u1',
      name: 'Thrain',
      raceId: 'dwarf',
      classId: 'fighter',
    });
    dwarf.currentMp = 0;
    const wizard = createStarterCharacter({
      id: 'w1',
      ownerUid: 'u2',
      name: 'Mira',
      raceId: 'human',
      classId: 'wizard',
    });
    wizard.currentMp = 1;
    const room = generateDungeonGraph(30, 'normal', createSeededRng(3), 2).rooms['room_1']!;
    const state = createCombatState({
      room,
      characters: [dwarf, wizard],
      difficulty: 'normal',
      isAmbush: false,
    });
    const dwarfUnit = state.units['hero:d1']!;
    const wizUnit = state.units['hero:w1']!;

    const defendRes = applyDefend(dwarfUnit);
    expect(dwarfUnit.isDefending).toBe(true);
    expect(defendRes.mpRestored).toBe(2); // 1 base + 1 Dwarf Iron Resolve

    const tapRes = applyBloodTap(wizUnit, false);
    expect(tapRes.ok).toBe(true);
    expect(tapRes.hpSpent).toBe(5);
    expect(tapRes.mpGained).toBe(4);
  });

  it('honors Half-Orc Relentless once per dungeon and revives Downed allies with First Aid', () => {
    const orc = createStarterCharacter({
      id: 'o1',
      ownerUid: 'u1',
      name: 'Grom',
      raceId: 'half_orc',
      classId: 'berserker',
    });
    const room = generateDungeonGraph(30, 'normal', createSeededRng(4), 1).rooms['room_1']!;
    const state = createCombatState({
      room,
      characters: [orc],
      difficulty: 'normal',
      isAmbush: false,
    });
    const unit = state.units['hero:o1']!;

    const first = applyDamageWithRelentless(unit, 999);
    expect(first.triggeredRelentless).toBe(true);
    expect(unit.hp).toBe(1);
    expect(unit.isDowned).toBe(false);

    const second = applyDamageWithRelentless(unit, 10);
    expect(second.triggeredRelentless).toBe(false);
    expect(second.becameDowned).toBe(true);
    expect(unit.isDowned).toBe(true);

    const heal = applyHeal(unit, 8, true);
    expect(heal.revived).toBe(true);
    expect(unit.isDowned).toBe(false);
    expect(unit.hp).toBe(8);
  });

  it('rolls sorted Initiative order and blocks occupied tiles in getReachableTiles', () => {
    const a = createStarterCharacter({
      id: 'a',
      ownerUid: 'u1',
      name: 'A',
      raceId: 'human',
      classId: 'fighter',
    });
    const b = createStarterCharacter({
      id: 'b',
      ownerUid: 'u2',
      name: 'B',
      raceId: 'elf',
      classId: 'rogue',
    });
    const room = generateDungeonGraph(30, 'normal', createSeededRng(5), 2).rooms['room_1']!;
    const state = createCombatState({
      room,
      characters: [a, b],
      difficulty: 'normal',
      isAmbush: false,
      rng: createSeededRng(99),
    });
    expect(state.initiativeOrder.length).toBe(Object.keys(state.units).length);
    for (let i = 0; i < state.initiativeOrder.length - 1; i++) {
      const curr = state.units[state.initiativeOrder[i]!]!;
      const next = state.units[state.initiativeOrder[i + 1]!]!;
      expect(curr.initiative).toBeGreaterThanOrEqual(next.initiative);
    }

    const heroA = state.units['hero:a']!;
    const heroB = state.units['hero:b']!;
    const reachable = getReachableTiles(heroB, state);
    expect(reachable.some((t) => t.x === heroA.x && t.y === heroA.y)).toBe(false);
  });

  it('preserves HP/MP without leveling and grants celebratory ~25% boost on level-up', () => {
    const h1 = createStarterCharacter({
      id: 'h1',
      ownerUid: 'u1',
      name: 'Aria',
      raceId: 'human',
      classId: 'fighter',
    });
    const h2 = createStarterCharacter({
      id: 'h2',
      ownerUid: 'u2',
      name: 'Vex',
      raceId: 'elf',
      classId: 'wizard',
    });
    h1.currentHp = 10;
    h1.currentMp = 2;
    h2.xp = 110; // Will cross 120 -> Level 2!
    h2.currentHp = 5;
    h2.currentMp = 1;

    const room = generateDungeonGraph(30, 'normal', createSeededRng(6), 2).rooms['room_1']!;
    const state = createCombatState({
      room,
      characters: [h1, h2],
      difficulty: 'normal',
      isAmbush: false,
    });

    const summary = applyPostFightRewards({
      state,
      characters: { h1, h2 },
      difficulty: 'normal',
      rng: createSeededRng(7),
    });

    expect(summary.xpAwardedEach).toBeGreaterThan(0);
    // h1 did NOT level up -> exact HP/MP preserved (NO auto-heal)
    expect(h1.level).toBe(1);
    expect(h1.currentHp).toBe(10);
    expect(h1.currentMp).toBe(2);

    // h2 leveled up to 2 -> received celebratory ~25% boost + max gains
    expect(h2.level).toBe(2);
    expect(h2.currentHp).toBeGreaterThan(5);
    expect(h2.currentMp).toBeGreaterThan(1);
    expect(summary.lootAwards).toHaveLength(2);
  });

  it('allows Ranger and Wizard full-board line-of-sight targeting and blocks behind pillars', () => {
    const ranger = createStarterCharacter({
      id: 'r1',
      ownerUid: 'u1',
      name: 'Rowan',
      raceId: 'elf',
      classId: 'ranger',
    });
    const wizard = createStarterCharacter({
      id: 'w1',
      ownerUid: 'u2',
      name: 'Lyra',
      raceId: 'human',
      classId: 'wizard',
    });
    const room = generateDungeonGraph(30, 'normal', createSeededRng(8), 2).rooms['room_1']!;
    room.width = 22;
    room.height = 14;
    room.obstacles = [];
    room.monsterIds = ['goblin_scout'];
    room.heroSpawns = [
      { x: 2, y: 6 },
      { x: 2, y: 8 },
    ];
    room.enemySpawns = [{ x: 20, y: 6 }]; // 18 tiles away!

    const state = createCombatState({
      room,
      characters: [ranger, wizard],
      difficulty: 'normal',
      isAmbush: false,
    });
    const rangerUnit = state.units['hero:r1']!;
    const wizardUnit = state.units['hero:w1']!;

    // Clear LOS across 22-wide room -> both weapon & Runes hit enemy 18 tiles away
    expect(
      getValidEnemyTargets(rangerUnit, rangerUnit, rangerUnit.attackRange ?? 1, state),
    ).toHaveLength(1);
    expect(
      getValidEnemyTargets(
        rangerUnit,
        rangerUnit,
        getAbilityDef('ranger', 'power_shot')!.range,
        state,
      ),
    ).toHaveLength(1);
    expect(
      getValidEnemyTargets(wizardUnit, wizardUnit, wizardUnit.attackRange ?? 1, state),
    ).toHaveLength(1);
    expect(
      getValidEnemyTargets(
        wizardUnit,
        wizardUnit,
        getAbilityDef('wizard', 'firebolt')!.range,
        state,
      ),
    ).toHaveLength(1);

    // Place pillar directly between ranger and goblin -> blocks LOS!
    state.obstacles = [{ x: 10, y: 6 }];
    expect(
      getValidEnemyTargets(rangerUnit, rangerUnit, rangerUnit.attackRange ?? 1, state),
    ).toHaveLength(0);
    expect(
      getValidEnemyTargets(
        rangerUnit,
        rangerUnit,
        getAbilityDef('ranger', 'power_shot')!.range,
        state,
      ),
    ).toHaveLength(0);
  });

  it('creates drop-in heroes at target party level and queues multi-milestone perk choices', () => {
    const { character: dropIn, pendingPerkLevels } = createCharacterAtLevel({
      id: 'd_in',
      ownerUid: 'u9',
      name: 'Zara',
      raceId: 'elf',
      classId: 'wizard',
      targetLevel: 9,
    });
    expect(dropIn.level).toBe(9);
    expect(dropIn.signatureRank).toBe(1);
    expect(pendingPerkLevels).toEqual([4, 8]);
    expect(EQUIPMENT_DEFS[dropIn.equipment.weapon!]?.tier).toBe(2);
    expect(EQUIPMENT_DEFS[dropIn.equipment.armor!]?.tier).toBe(2);

    // Multi-level jump via high-tier boss XP queues multiple perk milestones & upgrades signatureRank
    const hero = createStarterCharacter({
      id: 'jmp',
      ownerUid: 'u1',
      name: 'Aldric',
      raceId: 'human',
      classId: 'fighter',
    });
    hero.level = 3;
    hero.xp = 280;
    const room = generateDungeonGraph(30, 'normal', createSeededRng(10), 1, 4).rooms['room_1']!;
    room.monsterIds = ['rune_sovereign']; // 1500 XP -> jumps past Lv 4, 5, 6!
    const state = createCombatState({
      room,
      characters: [hero],
      difficulty: 'normal',
      isAmbush: false,
    });
    const summary = applyPostFightRewards({
      state,
      characters: { jmp: hero },
      difficulty: 'normal',
      rng: createSeededRng(11),
    });
    const lu = summary.levelUps.find((l) => l.characterId === 'jmp')!;
    expect(lu.newLevel).toBeGreaterThanOrEqual(6);
    expect(lu.pendingPerkLevels).toEqual([4]);
    expect(lu.signatureUpgraded).toBe(true);
    expect(hero.signatureRank).toBeGreaterThanOrEqual(1);
  });
});
