import { describe, expect, it } from 'vitest';
import {
  BiomeIdSchema,
  COUCH_REACTIONS,
  createSeededRng,
  createTavernBrawlRoom,
  findShortestRoomPath,
  generateDungeonGraph,
  getBossMonsterIdsForTier,
  getOppositeDirection,
  getStandardMonsterIdsForTier,
  MONSTER_DEFS,
  shouldSteerToBoss,
} from '../index.js';

describe('Dungeon Graph Generator & Pacing', () => {
  it('generates connected 2D branching mazes with reciprocal cardinal doors and room archetypes', () => {
    const d30 = generateDungeonGraph(30, 'normal', createSeededRng(100), 3);
    expect(d30.roomOrder.length).toBeGreaterThanOrEqual(5);
    expect(d30.roomOrder.length).toBeLessThanOrEqual(6);
    expect(d30.rooms[d30.bossRoomId]?.roomType).toBe('boss');

    const d60 = generateDungeonGraph(60, 'hard', createSeededRng(101), 4);
    expect(d60.roomOrder.length).toBeGreaterThanOrEqual(8);
    expect(d60.roomOrder.length).toBeLessThanOrEqual(10);
    expect(d60.rooms[d60.bossRoomId]?.roomType).toBe('boss');

    for (const graph of [d30, d60]) {
      const types = new Set(Object.values(graph.rooms).map((r) => r.roomType));
      expect(types.has('entry')).toBe(true);
      expect(types.has('boss')).toBe(true);
      expect(types.has('treasure')).toBe(true);
      expect(types.has('trap')).toBe(true);
      expect(types.has('story')).toBe(true);

      // Every room reachable from start, all doors reciprocal, interior doorway buffer clear
      for (const room of Object.values(graph.rooms)) {
        expect(room.gridX).toBeTypeOf('number');
        expect(room.gridY).toBeTypeOf('number');
        expect(room.width).toBeGreaterThanOrEqual(18);
        expect(room.width).toBeLessThanOrEqual(22);
        expect(room.height).toBeGreaterThanOrEqual(12);
        expect(room.height).toBeLessThanOrEqual(14);
        const path = findShortestRoomPath(graph, graph.startRoomId, room.id);
        expect(path[0]).toBe(graph.startRoomId);
        expect(path[path.length - 1]).toBe(room.id);

        for (const door of room.doors) {
          expect(door.direction).toBeTruthy();
          const target = graph.rooms[door.targetRoomId];
          expect(target).toBeDefined();
          const reciprocal = target!.doors.find(
            (td) => td.targetRoomId === room.id,
          );
          expect(reciprocal).toBeDefined();
          expect(reciprocal!.direction).toBe(
            getOppositeDirection(door.direction!),
          );
          // No interior obstacles within 2 tiles of any doorway
          const interiorBlocked = room.obstacles.filter(
            (o) =>
              o.x > 0 &&
              o.y > 0 &&
              o.x < room.width - 1 &&
              o.y < room.height - 1 &&
              Math.abs(o.x - door.x) + Math.abs(o.y - door.y) <= 2,
          );
          expect(interiorBlocked).toHaveLength(0);
        }
      }

      // Boss path helper returns connected path ending at boss
      const bossPath = findShortestRoomPath(
        graph,
        graph.startRoomId,
        graph.bossRoomId,
      );
      expect(bossPath.length).toBeGreaterThanOrEqual(2);
      expect(bossPath[bossPath.length - 1]).toBe(graph.bossRoomId);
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
    expect(d120.roomOrder.length).toBeGreaterThanOrEqual(11);
    expect(d120.roomOrder.length).toBeLessThanOrEqual(14);
    const bossT2 = d120.rooms[d120.bossRoomId]!.monsterIds[0]!;
    expect(MONSTER_DEFS[bossT2]?.tier).toBe(2);
    expect(MONSTER_DEFS[bossT2]?.isBoss).toBe(true);

    const d240 = generateDungeonGraph(240, 'hard', createSeededRng(201), 4, 3);
    expect(d240.roomOrder.length).toBeGreaterThanOrEqual(15);
    expect(d240.roomOrder.length).toBeLessThanOrEqual(18);
    const bossT3 = d240.rooms[d240.bossRoomId]!.monsterIds[0]!;
    expect(MONSTER_DEFS[bossT3]?.tier).toBe(3);

    const dMulti = generateDungeonGraph(0, 'nightmare', createSeededRng(202), 4, 4);
    expect(dMulti.roomOrder.length).toBeGreaterThanOrEqual(12);
    expect(dMulti.roomOrder.length).toBeLessThanOrEqual(16);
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

  it('tightens enemy spawns obstacle-safely within engagement distance of hero spawns', () => {
    const graph = generateDungeonGraph(60, 'normal', createSeededRng(404), 4);
    for (const room of Object.values(graph.rooms)) {
      const blocked = new Set(room.obstacles.map((o) => `${o.x},${o.y}`));
      const allSpawns = [...room.heroSpawns, ...room.enemySpawns];
      const seen = new Set<string>();
      for (const s of allSpawns) {
        const key = `${s.x},${s.y}`;
        expect(blocked.has(key)).toBe(false);
        expect(seen.has(key)).toBe(false);
        seen.add(key);
        expect(s.x).toBeGreaterThan(0);
        expect(s.y).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(room.width - 1);
        expect(s.y).toBeLessThan(room.height - 1);
      }
      // Closest hero-to-enemy Chebyshev separation <= 9 even in widest rooms
      const hero = room.heroSpawns[0]!;
      const enemy = room.enemySpawns[0]!;
      const sep = Math.max(Math.abs(enemy.x - hero.x), Math.abs(enemy.y - hero.y));
      expect(sep).toBeLessThanOrEqual(9);
    }
  });

  it('scales boss starting minions and solo room counts by party size', () => {
    const solo = generateDungeonGraph(30, 'normal', createSeededRng(505), 1);
    expect(solo.rooms[solo.startRoomId]!.monsterIds).toHaveLength(1);
    expect(solo.rooms[solo.bossRoomId]!.monsterIds).toHaveLength(1); // boss only, 0 minions

    const duo = generateDungeonGraph(30, 'normal', createSeededRng(506), 2);
    expect(duo.rooms[duo.bossRoomId]!.monsterIds).toHaveLength(1); // boss only, 0 minions

    const trio = generateDungeonGraph(30, 'normal', createSeededRng(507), 3);
    expect(trio.rooms[trio.bossRoomId]!.monsterIds).toHaveLength(2); // boss + 1 minion

    const party5 = generateDungeonGraph(30, 'normal', createSeededRng(508), 5);
    expect(party5.rooms[party5.bossRoomId]!.monsterIds).toHaveLength(3); // boss + 2 minions
  });

  it('builds a compact 14x10 tavern brawl arena with cover and tier-scaled non-boss enemies', () => {
    const graph = createTavernBrawlRoom(2, 4, createSeededRng(777), 'Chairs fly across the hearth!');
    expect(graph.biome).toBe('tavern_brawl');
    const room = graph.rooms[graph.startRoomId]!;
    expect(room.width).toBe(14);
    expect(room.height).toBe(10);
    expect(room.props.some((p) => p.kind === 'table')).toBe(true);
    expect(room.props.some((p) => p.kind === 'barrel')).toBe(true);
    expect(room.monsterIds.length).toBeGreaterThanOrEqual(2);
    expect(room.monsterIds.length).toBeLessThanOrEqual(4);
    for (const mid of room.monsterIds) {
      expect(MONSTER_DEFS[mid]?.tier).toBe(2);
      expect(MONSTER_DEFS[mid]?.isBoss).not.toBe(true);
    }

    const blocked = new Set(room.obstacles.map((o) => `${o.x},${o.y}`));
    const seen = new Set<string>();
    for (const s of [...room.heroSpawns, ...room.enemySpawns]) {
      const k = `${s.x},${s.y}`;
      expect(blocked.has(k)).toBe(false);
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }

    const solo = createTavernBrawlRoom(1, 1, createSeededRng(778), 'Solo scuffle');
    expect(solo.rooms[solo.startRoomId]!.monsterIds).toHaveLength(2);
  });

  it('attaches fallback moral dilemmas to story rooms in generated dungeons', () => {
    const graph = generateDungeonGraph(120, 'normal', createSeededRng(808), 3);
    const storyRooms = Object.values(graph.rooms).filter((r) => r.roomType === 'story');
    expect(storyRooms.length).toBeGreaterThan(0);
    for (const sr of storyRooms) {
      expect(sr.dilemma).toBeDefined();
      expect(sr.dilemma!.choices.length).toBeGreaterThanOrEqual(2);
    }
  });
});
