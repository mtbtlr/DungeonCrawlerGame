import React from 'react';
import {
  findShortestRoomPath,
  type DungeonGraph,
  type DungeonRoom,
  type DungeonRoomType,
} from '@dungeon/shared';

export interface MinimapRoomNode {
  id: string;
  gridX: number;
  gridY: number;
  roomType: DungeonRoomType;
  isCurrent: boolean;
  isComplete: boolean;
  onBossPath: boolean;
}

export interface MinimapFrontierNode {
  id: string;
  gridX: number;
  gridY: number;
  onBossPath: boolean;
}

export interface MinimapCorridor {
  key: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  onBossPath: boolean;
}

export interface MinimapData {
  visibleRooms: MinimapRoomNode[];
  frontierRooms: MinimapFrontierNode[];
  corridors: MinimapCorridor[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  visitedCount: number;
  totalCount: number;
}

function isRoomComplete(room: DungeonRoom): boolean {
  if (room.roomType === 'treasure') return room.looted;
  if (room.roomType === 'trap') {
    return Boolean(room.trap?.disarmed || room.trap?.triggered);
  }
  if (room.roomType === 'story') return Boolean(room.storyDiscovered);
  return room.cleared;
}

/** Computes fog-of-war minimap geometry (visited rooms, `?` frontier, corridors, boss path). */
export function computeMinimapData(
  graph: DungeonGraph,
  currentRoomId: string | null,
  bossSteeringActive: boolean,
): MinimapData {
  const allRooms = Object.values(graph.rooms);
  const bossPath =
    bossSteeringActive && currentRoomId
      ? findShortestRoomPath(graph, currentRoomId, graph.bossRoomId)
      : [];
  const bossPathSet = new Set(bossPath);
  const bossEdgeSet = new Set<string>();
  for (let i = 0; i < bossPath.length - 1; i++) {
    const a = bossPath[i]!;
    const b = bossPath[i + 1]!;
    bossEdgeSet.add(a < b ? `${a}|${b}` : `${b}|${a}`);
  }

  const visitedSet = new Set<string>();
  for (const r of allRooms) {
    if (r.visited || r.id === currentRoomId) visitedSet.add(r.id);
  }

  const frontierSet = new Set<string>();
  for (const rid of visitedSet) {
    const r = graph.rooms[rid];
    if (!r) continue;
    for (const d of r.doors) {
      if (!visitedSet.has(d.targetRoomId) && graph.rooms[d.targetRoomId]) {
        frontierSet.add(d.targetRoomId);
      }
    }
  }

  const visibleRooms: MinimapRoomNode[] = [];
  const frontierRooms: MinimapFrontierNode[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const track = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const rid of visitedSet) {
    const r = graph.rooms[rid];
    if (!r) continue;
    const gx = r.gridX ?? r.index;
    const gy = r.gridY ?? 0;
    track(gx, gy);
    visibleRooms.push({
      id: r.id,
      gridX: gx,
      gridY: gy,
      roomType: r.roomType,
      isCurrent: r.id === currentRoomId,
      isComplete: isRoomComplete(r),
      onBossPath: bossPathSet.has(r.id),
    });
  }

  for (const rid of frontierSet) {
    const r = graph.rooms[rid];
    if (!r) continue;
    const gx = r.gridX ?? r.index;
    const gy = r.gridY ?? 0;
    track(gx, gy);
    frontierRooms.push({
      id: r.id,
      gridX: gx,
      gridY: gy,
      onBossPath: bossPathSet.has(r.id),
    });
  }

  const seenEdges = new Set<string>();
  const corridors: MinimapCorridor[] = [];
  for (const rid of visitedSet) {
    const r = graph.rooms[rid];
    if (!r) continue;
    const rx = r.gridX ?? r.index;
    const ry = r.gridY ?? 0;
    for (const d of r.doors) {
      const target = graph.rooms[d.targetRoomId];
      if (!target) continue;
      if (!visitedSet.has(target.id) && !frontierSet.has(target.id)) continue;
      const key = r.id < target.id ? `${r.id}|${target.id}` : `${target.id}|${r.id}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      corridors.push({
        key,
        fromX: rx,
        fromY: ry,
        toX: target.gridX ?? target.index,
        toY: target.gridY ?? 0,
        onBossPath: bossEdgeSet.has(key),
      });
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 0;
    minY = 0;
    maxY = 0;
  }

  return {
    visibleRooms,
    frontierRooms,
    corridors,
    bounds: { minX, maxX, minY, maxY },
    visitedCount: visitedSet.size,
    totalCount: allRooms.length,
  };
}

const ROOM_STYLE: Record<DungeonRoomType, { bg: string; glyph: string; fg: string }> = {
  entry: { bg: '#26384d', glyph: 'E', fg: '#9fd0ff' },
  combat: { bg: '#3e2230', glyph: '⚔', fg: '#ff8a9b' },
  puzzle: { bg: '#35284d', glyph: 'P', fg: '#cbb8ff' },
  treasure: { bg: '#473618', glyph: '◆', fg: '#ffd561' },
  trap: { bg: '#4a291a', glyph: '!', fg: '#ffad5e' },
  story: { bg: '#1e3836', glyph: '✦', fg: '#78f0d8' },
  boss: { bg: '#571522', glyph: '♛', fg: '#ff637d' },
};

interface DungeonMinimapProps {
  graph: DungeonGraph | null;
  currentRoomId: string | null;
  bossSteeringActive: boolean;
}

export const DungeonMinimap: React.FC<DungeonMinimapProps> = ({
  graph,
  currentRoomId,
  bossSteeringActive,
}) => {
  if (!graph) return null;

  const data = computeMinimapData(graph, currentRoomId, bossSteeringActive);
  const cols = Math.max(1, data.bounds.maxX - data.bounds.minX + 1);
  const rows = Math.max(1, data.bounds.maxY - data.bounds.minY + 1);
  const cell = 38;
  const pad = 26;
  const viewW = cols * cell + pad * 2;
  const viewH = rows * cell + pad * 2;

  const toPx = (gx: number, gy: number) => ({
    x: pad + (gx - data.bounds.minX + 0.5) * cell,
    y: pad + (gy - data.bounds.minY + 0.5) * cell,
  });

  return (
    <div className="tv-minimap">
      <div className="tv-minimap-header">
        <strong style={{ color: 'var(--gold)', fontSize: '0.82rem' }}>Dungeon Map</strong>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {bossSteeringActive && <span className="badge danger">BOSS PATH</span>}
          <span className="small muted" style={{ fontSize: '0.72rem' }}>
            {data.visitedCount}/{data.totalCount}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="tv-minimap-svg"
        role="img"
        aria-label={`Dungeon minimap showing ${data.visitedCount} of ${data.totalCount} rooms explored`}
      >
        {/* Corridors */}
        {data.corridors.map((c) => {
          const p1 = toPx(c.fromX, c.fromY);
          const p2 = toPx(c.toX, c.toY);
          return (
            <line
              key={c.key}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={c.onBossPath ? '#ff5d6c' : '#655a85'}
              strokeWidth={c.onBossPath ? 4 : 3}
              strokeDasharray={c.onBossPath ? '5 3' : undefined}
              className={c.onBossPath ? 'minimap-boss-pulse' : undefined}
            />
          );
        })}

        {/* Frontier unvisited rooms (`?`) */}
        {data.frontierRooms.map((f) => {
          const p = toPx(f.gridX, f.gridY);
          return (
            <g key={f.id}>
              <rect
                x={p.x - 11}
                y={p.y - 11}
                width={22}
                height={22}
                rx={4}
                fill="#161224"
                stroke={f.onBossPath ? '#ff5d6c' : '#5e537a'}
                strokeWidth={2}
                strokeDasharray="3 2"
              />
              <text
                x={p.x}
                y={p.y + 4}
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill={f.onBossPath ? '#ff8a9b' : '#968bb3'}
              >
                ?
              </text>
            </g>
          );
        })}

        {/* Visited rooms */}
        {data.visibleRooms.map((r) => {
          const p = toPx(r.gridX, r.gridY);
          const style = ROOM_STYLE[r.roomType];
          return (
            <g key={r.id}>
              <rect
                x={p.x - 12}
                y={p.y - 12}
                width={24}
                height={24}
                rx={4}
                fill={style.bg}
                stroke={r.isCurrent ? '#f5c156' : r.onBossPath ? '#ff5d6c' : style.fg}
                strokeWidth={r.isCurrent ? 3 : 1.8}
              />
              <text
                x={p.x}
                y={p.y + 4}
                textAnchor="middle"
                fontSize="12"
                fontWeight="800"
                fill={r.isCurrent ? '#ffffff' : style.fg}
              >
                {style.glyph}
              </text>
              {r.isComplete && !r.isCurrent && (
                <circle cx={p.x + 10} cy={p.y - 10} r={4} fill="#46c88a" stroke="#0d0a16" strokeWidth={1} />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
