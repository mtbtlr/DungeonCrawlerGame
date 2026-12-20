import { describe, expect, it } from 'vitest';
import { createSeededRng, generateDungeonGraph } from '@dungeon/shared';
import { computeMinimapData } from '../DungeonMinimap.js';

describe('DungeonMinimap computeMinimapData', () => {
  it('hides unseen rooms under fog-of-war and reveals only visited + adjacent frontier nodes', () => {
    const graph = generateDungeonGraph(60, 'normal', createSeededRng(77), 3);
    const start = graph.rooms[graph.startRoomId]!;
    const data = computeMinimapData(graph, start.id, false);

    expect(data.visibleRooms.map((r) => r.id)).toEqual([start.id]);
    expect(data.frontierRooms.length).toBe(start.doors.length);
    expect(data.visitedCount).toBe(1);
    expect(data.visitedCount + data.frontierRooms.length).toBeLessThan(data.totalCount);
  });

  it('highlights the shortest corridor path to the boss when bossSteeringActive is true', () => {
    const graph = generateDungeonGraph(30, 'normal', createSeededRng(88), 3);
    const data = computeMinimapData(graph, graph.startRoomId, true);

    expect(data.visibleRooms[0]?.onBossPath).toBe(true);
    expect(data.corridors.some((c) => c.onBossPath)).toBe(true);
  });
});
