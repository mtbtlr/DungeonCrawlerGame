import { describe, expect, it } from 'vitest';
import {
  BiomeIdSchema,
  COUCH_REACTIONS,
  createSeededRng,
  generateDungeonGraph,
  getBossMonsterIdsForTier,
  getStandardMonsterIdsForTier,
  MONSTER_DEFS,
  shouldSteerToBoss,
} from '../index.js';

describe('Dungeon Graph Generator & Pacing', () => {
  it('generates 3-4 rooms for 30m and 5-6 rooms for 1h ending in a boss room', () => {
    const d30 = generateDungeonGraph(30, 'normal', createSeededRng(100), 3);
    expect(d30.roomOrder.length).toBeGreaterThanOrEqual(3);
    expect(d30.roomOrder.length).toBeLessThanOrEqual(4);
    expect(d30.rooms[d30.bossRoomId]?.roomType).toBe('boss');

    const d60 = generateDungeonGraph(60, 'hard', createSeededRng(101), 4);
    expect(d60.roomOrder.length).toBeGreaterThanOrEqual(5);
    expect(d60.roomOrder.length).toBeLessThanOrEqual(6);
    expect(d60.rooms[d60.bossRoomId]?.roomType).toBe('boss');

    for (const room of Object.values(d30.rooms)) {
      expect(room.width).toBeGreaterThanOrEqual(18);
      expect(room.width).toBeLessThanOrEqual(22);
      expect(room.height).toBeGreaterThanOrEqual(12);
      expect(room.height).toBeLessThanOrEqual(14);
      expect(room.heroSpawns.length).toBeGreaterThanOrEqual(4);
      expect(room.enemySpawns.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('activates boss steering at ~80% of target session duration', () => {
    expect(shouldSteerToBoss(23 * 60, 30)).toBe(false);
    expect(shouldSteerToBoss(24 * 60, 30)).toBe(true);
    expect(shouldSteerToBoss(47 * 60, 60)).toBe(false);
    expect(shouldSteerToBoss(48 * 60, 60)).toBe(true);
    expect(shouldSteerToBoss(99999, 0)).toBe(false);
    expect(shouldSteerToBoss(95 * 60, 120)).toBe(false);
    expect(shouldSteerToBoss(96 * 60, 120)).toBe(true);
    expect(shouldSteerToBoss(191 * 60, 240)).toBe(false);
    expect(shouldSteerToBoss(192 * 60, 240)).toBe(true);
  });

  it('scales room counts for 2h, 4h, and Multiday and picks tier-matched monsters', () => {
    const d120 = generateDungeonGraph(120, 'normal', createSeededRng(200), 4, 2);
    expect(d120.roomOrder.length).toBeGreaterThanOrEqual(8);
    expect(d120.roomOrder.length).toBeLessThanOrEqual(10);
    const bossT2 = d120.rooms[d120.bossRoomId]!.monsterIds[0]!;
    expect(MONSTER_DEFS[bossT2]?.tier).toBe(2);
    expect(MONSTER_DEFS[bossT2]?.isBoss).toBe(true);

    const d240 = generateDungeonGraph(240, 'hard', createSeededRng(201), 4, 3);
    expect(d240.roomOrder.length).toBeGreaterThanOrEqual(12);
    expect(d240.roomOrder.length).toBeLessThanOrEqual(15);
    const bossT3 = d240.rooms[d240.bossRoomId]!.monsterIds[0]!;
    expect(MONSTER_DEFS[bossT3]?.tier).toBe(3);

    const dMulti = generateDungeonGraph(0, 'nightmare', createSeededRng(202), 4, 4);
    expect(dMulti.roomOrder.length).toBeGreaterThanOrEqual(8);
    expect(dMulti.roomOrder.length).toBeLessThanOrEqual(12);
    const bossT4 = dMulti.rooms[dMulti.bossRoomId]!.monsterIds[0]!;
    expect(MONSTER_DEFS[bossT4]?.tier).toBe(4);

    for (const tier of [1, 2, 3, 4] as const) {
      expect(getStandardMonsterIdsForTier(tier).length).toBe(4);
      expect(getBossMonsterIdsForTier(tier).length).toBe(2);
    }
  });

  it('defaults dungeon biome to sunken_crypt, accepts explicit biomes, and validates COUCH_REACTIONS', () => {
    const defaultDungeon = generateDungeonGraph(30, 'normal', createSeededRng(300), 2);
    expect(defaultDungeon.biome).toBe('sunken_crypt');

    const frostDungeon = generateDungeonGraph(
      30,
      'normal',
      createSeededRng(301),
      2,
      1,
      'frozen_sanctum',
    );
    expect(frostDungeon.biome).toBe('frozen_sanctum');

    expect(BiomeIdSchema.safeParse('lava_vault').success).toBe(true);
    expect(BiomeIdSchema.safeParse('astral_spire').success).toBe(true);
    expect(BiomeIdSchema.safeParse('invalid_biome').success).toBe(false);
    expect(COUCH_REACTIONS).toHaveLength(6);
    expect(COUCH_REACTIONS.map((r) => r.id)).toEqual([
      'sword',
      'fire',
      'party',
      'shock',
      'skull',
      'shield',
    ]);
  });
});
