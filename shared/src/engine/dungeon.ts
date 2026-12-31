import { getBossPartyScale } from '../data/difficulty.js';
import { STORY_DILEMMA_TEMPLATES } from '../data/lore.js';
import {
  getBossMonsterIdsForTier,
  getStandardMonsterIdsForTier,
  MONSTER_DEFS,
} from '../data/monsters.js';
import type {
  BiomeId,
  Difficulty,
  DoorDirection,
  DungeonDoor,
  DungeonGraph,
  DungeonProp,
  DungeonRoom,
  DungeonRoomType,
  RoomDilemma,
  RoomTrap,
  SessionDurationMinutes,
  TileCoord,
} from '../types/schema.js';
import type { Rng } from './rng.js';

const DIR_DELTAS: Record<DoorDirection, { dx: number; dy: number }> = {
  north: { dx: 0, dy: -1 },
  south: { dx: 0, dy: 1 },
  east: { dx: 1, dy: 0 },
  west: { dx: -1, dy: 0 },
};

const DIR_LABELS: Record<DoorDirection, string> = {
  north: 'Northern Arch',
  south: 'Southern Gate',
  east: 'Eastern Door',
  west: 'Western Door',
};

const ALL_DIRS: DoorDirection[] = ['north', 'south', 'east', 'west'];

export function getOppositeDirection(dir: DoorDirection): DoorDirection {
  switch (dir) {
    case 'north':
      return 'south';
    case 'south':
      return 'north';
    case 'east':
      return 'west';
    case 'west':
      return 'east';
  }
}

const COMBAT_ROOM_NAMES = [
  'Lantern Crypt',
  'Pillared Ossuary',
  'Flooded Cistern',
  'Ashen Antechamber',
  'Bone Gallery',
  'Guard Barracks',
];

const TREASURE_ROOM_NAMES = [
  'Gilded Vault',
  'Reliquary Alcove',
  'Forgotten Hoard',
];

const TRAP_ROOM_NAMES = [
  'Dart Corridor',
  'Cursed Glyph Hall',
  'Collapsing Passage',
];

const STORY_ROOM_NAMES = [
  'Whispering Shrine',
  'Hall of Echoing Murals',
  'Fallen Scout Camp',
];

const BOSS_ROOM_NAMES = ['Sanctum of the Dread Knight', 'Throne of Bones'];

const DUNGEON_TITLES = [
  'The Sunken Crypt of Vael',
  'Catacombs of the Ashen Crown',
  'Barrow of the Hollow King',
];

const TRAP_TEMPLATES: Array<Pick<RoomTrap, 'name' | 'description' | 'stat'>> = [
  {
    name: 'Poison Dart Wall',
    description:
      'Tiny brass apertures line the mortar seams, linked to a sunken flagstone trigger plate.',
    stat: 'perception',
  },
  {
    name: 'Swinging Blade Pendulum',
    description:
      'Deep semicircular scars mark the ceiling where rusted iron scythes wait on a tripwire.',
    stat: 'dexterity',
  },
  {
    name: 'Volatile Rune Seal',
    description:
      'Fractured crimson glyphs hum faintly beneath the dust, poised to discharge arcane sparks.',
    stat: 'arcana',
  },
];

const STORY_BEATS = [
  'Carved across the fractured stone mural are warnings of the wardens who broke their oath to seal the ancient threat below. A faint golden inscription grants brief clarity to the party.',
  'Beside an extinguished lantern lies a tattered scout journal revealing the guardian’s cruel hunger for runic light. Reading the final pledge steels your resolve.',
  'A kneeling marble monument murmurs forgotten hymns of the first Rune Masters. Its waning ember wraps around your shoulders like a quiet blessing.',
];

function getDoorCoord(dir: DoorDirection, width: number, height: number): TileCoord {
  const midX = Math.floor(width / 2);
  const midY = Math.floor(height / 2);
  switch (dir) {
    case 'north':
      return { x: midX, y: 0 };
    case 'south':
      return { x: midX, y: height - 1 };
    case 'east':
      return { x: width - 1, y: midY };
    case 'west':
      return { x: 0, y: midY };
  }
}

function isNearAnyDoor(x: number, y: number, doorCoords: TileCoord[]): boolean {
  return doorCoords.some((d) => Math.abs(x - d.x) + Math.abs(y - d.y) <= 2);
}

function buildRoomObstacles(
  width: number,
  height: number,
  doorCoords: TileCoord[],
): TileCoord[] {
  const obstacles: TileCoord[] = [];
  for (let x = 0; x < width; x++) {
    obstacles.push({ x, y: 0 });
    obstacles.push({ x, y: height - 1 });
  }
  for (let y = 1; y < height - 1; y++) {
    obstacles.push({ x: 0, y });
    obstacles.push({ x: width - 1, y });
  }

  const midX = Math.floor(width / 2);
  const midY = Math.floor(height / 2);
  const leftCol = Math.max(4, midX - 4);
  const rightCol = Math.min(width - 5, midX + 4);

  const candidates: TileCoord[] = [
    { x: leftCol, y: 2 },
    { x: leftCol, y: height - 3 },
    { x: rightCol, y: 2 },
    { x: rightCol, y: height - 3 },
  ];

  if (height >= 12) {
    candidates.push(
      { x: midX - 2, y: midY - 2 },
      { x: midX + 2, y: midY + 2 },
    );
  }
  if (width >= 20) {
    candidates.push(
      { x: midX - 2, y: 2 },
      { x: midX + 2, y: height - 3 },
    );
  }

  for (const c of candidates) {
    if (!isNearAnyDoor(c.x, c.y, doorCoords)) {
      obstacles.push(c);
    }
  }
  return obstacles;
}

function findNearestOpenSpawnTile(
  preferred: TileCoord,
  width: number,
  height: number,
  blocked: Set<string>,
): TileCoord {
  const clampX = (x: number) => Math.max(1, Math.min(width - 2, x));
  const clampY = (y: number) => Math.max(1, Math.min(height - 2, y));
  const start = { x: clampX(preferred.x), y: clampY(preferred.y) };
  if (!blocked.has(`${start.x},${start.y}`)) return start;

  for (let radius = 1; radius <= Math.max(width, height); radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const cx = start.x + dx;
        const cy = start.y + dy;
        if (cx <= 0 || cy <= 0 || cx >= width - 1 || cy >= height - 1) continue;
        if (!blocked.has(`${cx},${cy}`)) return { x: cx, y: cy };
      }
    }
  }
  return start;
}

function buildSpawns(
  width: number,
  height: number,
  obstacles: TileCoord[] = [],
): {
  heroSpawns: TileCoord[];
  enemySpawns: TileCoord[];
} {
  const midY = Math.floor(height / 2);
  const blocked = new Set(obstacles.map((o) => `${o.x},${o.y}`));

  const rawHeroSpawns: TileCoord[] = [
    { x: 2, y: midY - 1 },
    { x: 2, y: midY },
    { x: 3, y: midY - 1 },
    { x: 3, y: midY },
    { x: 2, y: Math.min(height - 2, midY + 1) },
    { x: 3, y: Math.min(height - 2, midY + 1) },
  ];
  const heroSpawns = rawHeroSpawns.map((t) => {
    const resolved = findNearestOpenSpawnTile(t, width, height, blocked);
    blocked.add(`${resolved.x},${resolved.y}`);
    return resolved;
  });

  // Tightened center-right engagement band (~56%-64% room width, capped so separation stays <= 9 tiles)
  const nearX = Math.max(6, Math.min(11, Math.round(width * 0.56)));
  const farX = Math.max(nearX + 1, Math.min(13, Math.round(width * 0.64)));
  const rawEnemySpawns: TileCoord[] = [
    { x: nearX, y: midY - 1 },
    { x: nearX, y: midY },
    { x: farX, y: midY - 2 },
    { x: farX, y: midY + 1 },
    { x: nearX, y: midY + 2 },
  ];
  const enemySpawns = rawEnemySpawns.map((t) => {
    const resolved = findNearestOpenSpawnTile(t, width, height, blocked);
    blocked.add(`${resolved.x},${resolved.y}`);
    return resolved;
  });

  return { heroSpawns, enemySpawns };
}

function coordKey(x: number, y: number): string {
  return `${x},${y}`;
}

interface MazeNode {
  id: string;
  x: number;
  y: number;
  edges: Map<DoorDirection, string>;
}

function bfsDistances(
  nodes: Map<string, MazeNode>,
  startId: string,
): Map<string, number> {
  const dist = new Map<string, number>([[startId, 0]]);
  const queue = [startId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const node = nodes.get(curr);
    if (!node) continue;
    const d = dist.get(curr) ?? 0;
    for (const nextId of node.edges.values()) {
      if (!dist.has(nextId)) {
        dist.set(nextId, d + 1);
        queue.push(nextId);
      }
    }
  }
  return dist;
}

export function generateDungeonGraph(
  durationMinutes: SessionDurationMinutes,
  difficulty: Difficulty,
  rng: Rng,
  partySize = 4,
  tier: 1 | 2 | 3 | 4 = 1,
  biome: BiomeId = 'sunken_crypt',
): DungeonGraph {
  const roomCount =
    durationMinutes === 30
      ? rng.int(5, 6)
      : durationMinutes === 60
        ? rng.int(8, 10)
        : durationMinutes === 120
          ? rng.int(11, 14)
          : durationMinutes === 240
            ? rng.int(15, 18)
            : rng.int(12, 16); // Multiday (0)

  const nodes = new Map<string, MazeNode>();
  const coordToId = new Map<string, string>();
  const roomOrder: string[] = [];

  const addNode = (x: number, y: number): MazeNode => {
    const id = `room_${roomOrder.length + 1}`;
    const node: MazeNode = { id, x, y, edges: new Map() };
    nodes.set(id, node);
    coordToId.set(coordKey(x, y), id);
    roomOrder.push(id);
    return node;
  };

  const linkNodes = (a: MazeNode, b: MazeNode, dirFromA: DoorDirection): void => {
    a.edges.set(dirFromA, b.id);
    b.edges.set(getOppositeDirection(dirFromA), a.id);
  };

  const startNode = addNode(0, 0);
  const active: string[] = [startNode.id];

  while (roomOrder.length < roomCount && active.length > 0) {
    // 60% pick random existing active node -> creates branches & dead ends!
    const pickIdx =
      rng.next() < 0.6 ? rng.int(0, active.length - 1) : active.length - 1;
    const parentId = active[pickIdx]!;
    const parent = nodes.get(parentId)!;

    const freeDirs = ALL_DIRS.filter((d) => {
      const { dx, dy } = DIR_DELTAS[d];
      return !coordToId.has(coordKey(parent.x + dx, parent.y + dy));
    });

    if (freeDirs.length === 0) {
      active.splice(pickIdx, 1);
      continue;
    }

    const dir = freeDirs[rng.int(0, freeDirs.length - 1)]!;
    const { dx, dy } = DIR_DELTAS[dir];
    const child = addNode(parent.x + dx, parent.y + dy);
    linkNodes(parent, child, dir);
    active.push(child.id);
  }

  // Optional ~15% loop edge while always keeping at least one non-entry dead-end leaf
  const countNonEntryLeaves = () =>
    roomOrder.filter((id) => id !== startNode.id && (nodes.get(id)?.edges.size ?? 0) === 1).length;

  if (roomOrder.length >= 6 && countNonEntryLeaves() >= 2) {
    for (const id of roomOrder) {
      if (rng.next() > 0.15) continue;
      const a = nodes.get(id)!;
      for (const dir of ALL_DIRS) {
        if (a.edges.has(dir)) continue;
        const { dx, dy } = DIR_DELTAS[dir];
        const neighborId = coordToId.get(coordKey(a.x + dx, a.y + dy));
        if (!neighborId) continue;
        const b = nodes.get(neighborId)!;
        // Skip if linking eliminates our last non-entry dead ends
        const leavesLost =
          (a.id !== startNode.id && a.edges.size === 1 ? 1 : 0) +
          (b.id !== startNode.id && b.edges.size === 1 ? 1 : 0);
        if (countNonEntryLeaves() - leavesLost >= 1) {
          linkNodes(a, b, dir);
          break;
        }
      }
    }
  }

  // Pick farthest node from start as Boss Sanctum
  const distances = bfsDistances(nodes, startNode.id);
  let bossId = roomOrder[roomOrder.length - 1]!;
  let maxDist = -1;
  for (const id of roomOrder) {
    if (id === startNode.id) continue;
    const d = distances.get(id) ?? 0;
    if (d > maxDist) {
      maxDist = d;
      bossId = id;
    }
  }

  // Assign room archetypes: guaranteed treasure, trap, and story rooms
  const roleMap = new Map<string, DungeonRoomType>();
  roleMap.set(startNode.id, 'entry');
  roleMap.set(bossId, 'boss');

  const remaining = roomOrder.filter((id) => !roleMap.has(id));
  const deadEndLeaves = remaining
    .filter((id) => (nodes.get(id)?.edges.size ?? 0) === 1)
    .sort((a, b) => (distances.get(b) ?? 0) - (distances.get(a) ?? 0));
  const corridors = remaining.filter((id) => (nodes.get(id)?.edges.size ?? 0) >= 2);

  const assignFirstFree = (
    preferred: string[],
    fallback: string[],
    type: DungeonRoomType,
  ): boolean => {
    const pick =
      preferred.find((id) => !roleMap.has(id)) ??
      fallback.find((id) => !roleMap.has(id));
    if (!pick) return false;
    roleMap.set(pick, type);
    return true;
  };

  assignFirstFree(deadEndLeaves, remaining, 'treasure');
  assignFirstFree(deadEndLeaves, remaining, 'story');
  assignFirstFree(corridors, remaining, 'trap');

  if (roomOrder.length >= 9) {
    assignFirstFree(deadEndLeaves, remaining, 'treasure');
    assignFirstFree(remaining, remaining, 'story');
    assignFirstFree(corridors, remaining, 'trap');
  }

  for (const id of remaining) {
    if (!roleMap.has(id)) roleMap.set(id, 'combat');
  }

  const standardPool = getStandardMonsterIdsForTier(tier);
  const bossPool = getBossMonsterIdsForTier(tier);
  const bossMonsterId =
    bossPool[rng.int(0, bossPool.length - 1)] ?? 'dread_knight';
  const title =
    DUNGEON_TITLES[rng.int(0, DUNGEON_TITLES.length - 1)] ?? DUNGEON_TITLES[0]!;

  const rooms: Record<string, DungeonRoom> = {};

  roomOrder.forEach((id, i) => {
    const node = nodes.get(id)!;
    const roomType = roleMap.get(id) ?? 'combat';
    const isBoss = roomType === 'boss';
    const isEntry = roomType === 'entry';
    const width = isBoss ? 22 : rng.int(18, 20);
    const height = isBoss ? 14 : rng.int(12, 13);

    const doors: DungeonDoor[] = [];
    for (const dir of ALL_DIRS) {
      const targetId = node.edges.get(dir);
      if (!targetId) continue;
      const coord = getDoorCoord(dir, width, height);
      const leadsToBoss = targetId === bossId;
      doors.push({
        id: `${id}_door_${dir}`,
        targetRoomId: targetId,
        direction: dir,
        label: leadsToBoss
          ? `${dir[0]!.toUpperCase()}${dir.slice(1)} Boss Gate`
          : DIR_LABELS[dir],
        x: coord.x,
        y: coord.y,
        locked: false,
      });
    }

    const doorCoords = doors.map((d) => ({ x: d.x, y: d.y }));
    const obstacles = buildRoomObstacles(width, height, doorCoords);
    const { heroSpawns, enemySpawns } = buildSpawns(width, height, obstacles);

    const monsterIds: string[] = [];
    if (isBoss) {
      const startingMinions = getBossPartyScale(partySize).startingMinions;
      monsterIds.push(bossMonsterId);
      for (let m = 0; m < startingMinions; m++) {
        monsterIds.push(
          standardPool[rng.int(0, standardPool.length - 1)] ?? 'skeleton_guard',
        );
      }
    } else if (roomType === 'combat') {
      const enemyCount = partySize <= 1 ? 1 : Math.max(2, Math.min(4, partySize));
      for (let m = 0; m < enemyCount; m++) {
        monsterIds.push(
          standardPool[rng.int(0, standardPool.length - 1)] ?? 'goblin_scout',
        );
      }
    } else if (isEntry) {
      if (partySize <= 1) {
        monsterIds.push(
          tier === 1
            ? 'goblin_scout'
            : (standardPool[rng.int(0, standardPool.length - 1)] ?? 'goblin_scout'),
        );
      } else if (tier === 1) {
        monsterIds.push('goblin_scout', 'skeleton_guard');
      } else {
        for (let m = 0; m < 2; m++) {
          monsterIds.push(
            standardPool[rng.int(0, standardPool.length - 1)] ?? 'goblin_scout',
          );
        }
      }
    }

    const props: DungeonProp[] = [
      {
        id: `${id}_torch_nw`,
        kind: 'torch',
        label: 'Flickering Brazier',
        x: 4,
        y: 1,
        interacted: false,
      },
      {
        id: `${id}_torch_ne`,
        kind: 'torch',
        label: 'Flickering Brazier',
        x: width - 5,
        y: 1,
        interacted: false,
      },
    ];

    let trap: RoomTrap | undefined;
    let storyBeat: string | undefined;
    let storyDiscovered: boolean | undefined;
    let dilemma: RoomDilemma | undefined;

    if (roomType === 'treasure') {
      props.push({
        id: `${id}_vault_chest`,
        kind: 'chest',
        label: 'Gilded Vault Chest',
        x: Math.floor(width / 2),
        y: Math.floor(height / 2),
        interacted: false,
      });
    } else if (roomType === 'trap') {
      const tmpl = TRAP_TEMPLATES[rng.int(0, TRAP_TEMPLATES.length - 1)]!;
      trap = {
        name: tmpl.name,
        description: tmpl.description,
        stat: tmpl.stat,
        dc: 10 + tier * 2,
        damageDice: { count: 1, sides: 6, flat: tier },
        disarmed: false,
        triggered: false,
      };
      props.push({
        id: `${id}_trap_mechanism`,
        kind: 'lever',
        label: tmpl.name,
        x: Math.floor(width / 2),
        y: Math.floor(height / 2),
        interacted: false,
        description: tmpl.description,
      });
    } else if (roomType === 'story') {
      storyBeat = STORY_BEATS[rng.int(0, STORY_BEATS.length - 1)]!;
      storyDiscovered = false;
      const dTmpl = STORY_DILEMMA_TEMPLATES[rng.int(0, STORY_DILEMMA_TEMPLATES.length - 1)]!;
      dilemma = {
        id: `${id}_${dTmpl.id}`,
        title: dTmpl.title,
        prompt: dTmpl.prompt,
        choices: dTmpl.choices.map((c) => ({ ...c })),
      };
      props.push({
        id: `${id}_lore_monument`,
        kind: 'statue',
        label: 'Ancient Lore Monument',
        x: Math.floor(width / 2),
        y: Math.floor(height / 2),
        interacted: false,
        description: storyBeat,
      });
    } else if (isBoss) {
      props.push({
        id: `${id}_altar`,
        kind: 'altar',
        label: 'Cursed Altar',
        x: Math.floor(width / 2),
        y: Math.floor(height / 2),
        interacted: false,
      });
    } else {
      props.push({
        id: `${id}_chest`,
        kind: 'chest',
        label: 'Ironbound Chest',
        x: Math.floor(width / 2) + 1,
        y: height - 3,
        interacted: false,
      });
    }

    const name = isBoss
      ? (BOSS_ROOM_NAMES[rng.int(0, BOSS_ROOM_NAMES.length - 1)] ?? 'Boss Sanctum')
      : isEntry
        ? 'Sunken Entry Hall'
        : roomType === 'treasure'
          ? (TREASURE_ROOM_NAMES[i % TREASURE_ROOM_NAMES.length] ?? 'Gilded Vault')
          : roomType === 'trap'
            ? (TRAP_ROOM_NAMES[i % TRAP_ROOM_NAMES.length] ?? 'Trapped Passage')
            : roomType === 'story'
              ? (STORY_ROOM_NAMES[i % STORY_ROOM_NAMES.length] ?? 'Lore Chamber')
              : (COMBAT_ROOM_NAMES[i % COMBAT_ROOM_NAMES.length] ?? `Chamber ${i + 1}`);

    const description = isBoss
      ? 'Ancient runes blaze across the sanctum floor as the dungeon overlord rises.'
      : isEntry
        ? 'Damp flagstones lead inward from the crypt entrance, branching into dark corridors.'
        : roomType === 'treasure'
          ? 'Gleaming brass lockboxes rest in a quiet side vault untouched for centuries.'
          : roomType === 'trap'
            ? 'Suspicious grooves and humming mechanisms betray an armed dungeon trap.'
            : roomType === 'story'
              ? 'Weathered carvings and silent relics preserve a crucial fragment of the dungeon’s past.'
              : 'Torchlight flickers across carved pillars, scattered bones, and heavy ironwork.';

    rooms[id] = {
      id,
      name,
      index: i,
      roomType,
      gridX: node.x,
      gridY: node.y,
      width,
      height,
      obstacles,
      props,
      doors,
      heroSpawns,
      enemySpawns,
      monsterIds,
      cleared: monsterIds.length === 0,
      visited: isEntry,
      inspected: false,
      looted: false,
      ...(trap ? { trap } : {}),
      ...(storyBeat ? { storyBeat, storyDiscovered } : {}),
      ...(dilemma ? { dilemma } : {}),
      description,
    };
  });

  return {
    id: `dungeon_${Date.now()}`,
    title,
    biome,
    targetDurationMinutes: durationMinutes,
    difficulty,
    rooms,
    roomOrder,
    startRoomId: startNode.id,
    bossRoomId: bossId,
  };
}

/** BFS shortest room path from `fromRoomId` to `toRoomId` inclusive (empty if unreachable). */
export function findShortestRoomPath(
  graph: DungeonGraph,
  fromRoomId: string,
  toRoomId: string,
): string[] {
  if (!graph.rooms[fromRoomId] || !graph.rooms[toRoomId]) return [];
  if (fromRoomId === toRoomId) return [fromRoomId];

  const prev = new Map<string, string | null>([[fromRoomId, null]]);
  const queue: string[] = [fromRoomId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === toRoomId) break;
    const room = graph.rooms[curr];
    if (!room) continue;
    for (const door of room.doors) {
      if (!prev.has(door.targetRoomId) && graph.rooms[door.targetRoomId]) {
        prev.set(door.targetRoomId, curr);
        queue.push(door.targetRoomId);
      }
    }
  }

  if (!prev.has(toRoomId)) return [];
  const path: string[] = [];
  let cursor: string | null = toRoomId;
  while (cursor) {
    path.unshift(cursor);
    cursor = prev.get(cursor) ?? null;
  }
  return path;
}

/** Returns true when elapsed time reaches >= 80% of target session duration. */
export function shouldSteerToBoss(
  elapsedSeconds: number,
  targetDurationMinutes: number,
): boolean {
  if (targetDurationMinutes <= 0) return false;
  return elapsedSeconds >= targetDurationMinutes * 60 * 0.8;
}

/**
 * Builds a compact 14x10 warm timber-and-lantern Tavern / Alleyway brawl arena.
 * Scales 2-4 non-boss thugs/brawlers to the party size and tier.
 */
export function createTavernBrawlRoom(
  tier: 1 | 2 | 3 | 4,
  partySize: number,
  rng: Rng,
  reason = 'Tempers flare over spilled ale and loose tongues!',
): DungeonGraph {
  const width = 14;
  const height = 10;
  const obstacles: TileCoord[] = [];
  const props: DungeonProp[] = [
    {
      id: 'tavern_lantern_nw',
      kind: 'torch',
      label: 'Warm Hearth Lantern',
      x: 3,
      y: 1,
      interacted: false,
    },
    {
      id: 'tavern_lantern_ne',
      kind: 'torch',
      label: 'Brass Wall Lantern',
      x: 10,
      y: 1,
      interacted: false,
    },
  ];

  // Outer perimeter walls
  for (let x = 0; x < width; x++) {
    obstacles.push({ x, y: 0 }, { x, y: height - 1 });
  }
  for (let y = 1; y < height - 1; y++) {
    obstacles.push({ x: 0, y }, { x: width - 1, y });
  }

  // Interior tables and barrels as tactical cover
  const coverTiles: Array<{ x: number; y: number; kind: 'table' | 'barrel'; label: string }> = [
    { x: 5, y: 3, kind: 'table', label: 'Oak Table' },
    { x: 5, y: 6, kind: 'table', label: 'Splintered Table' },
    { x: 8, y: 4, kind: 'table', label: 'Round Ale Table' },
    { x: 7, y: 7, kind: 'barrel', label: 'Ale Barrel' },
    { x: 11, y: 2, kind: 'barrel', label: 'Stacked Cask' },
  ];
  coverTiles.forEach((c, idx) => {
    obstacles.push({ x: c.x, y: c.y });
    props.push({
      id: `tavern_cover_${idx}`,
      kind: c.kind,
      label: c.label,
      x: c.x,
      y: c.y,
      interacted: false,
    });
  });

  const heroSpawns: TileCoord[] = [
    { x: 2, y: 4 },
    { x: 2, y: 5 },
    { x: 3, y: 3 },
    { x: 3, y: 6 },
    { x: 2, y: 2 },
    { x: 2, y: 7 },
  ];

  const enemySpawns: TileCoord[] = [
    { x: 10, y: 4 },
    { x: 10, y: 5 },
    { x: 9, y: 3 },
    { x: 11, y: 6 },
  ];

  const standardIds = getStandardMonsterIdsForTier(tier).filter(
    (id) => !MONSTER_DEFS[id]?.isBoss && MONSTER_DEFS[id]?.archetype !== 'caster',
  );
  const pool = standardIds.length > 0 ? standardIds : getStandardMonsterIdsForTier(tier);
  const enemyCount = Math.max(2, Math.min(4, partySize <= 1 ? 2 : partySize <= 3 ? 3 : 4));
  const monsterIds: string[] = [];
  for (let i = 0; i < enemyCount; i++) {
    monsterIds.push(pool[rng.int(0, pool.length - 1)]!);
  }

  const roomId = 'tavern_brawl_1';
  const room: DungeonRoom = {
    id: roomId,
    name: 'The Crimson Hearth — Brawl!',
    index: 0,
    roomType: 'combat',
    gridX: 0,
    gridY: 0,
    width,
    height,
    obstacles,
    props,
    doors: [],
    heroSpawns,
    enemySpawns,
    monsterIds,
    cleared: false,
    visited: true,
    inspected: true,
    looted: true,
    description: reason,
  };

  return {
    id: `tavern_brawl_${Date.now()}`,
    title: 'Tavern Brawl',
    biome: 'tavern_brawl',
    storyline: reason,
    targetDurationMinutes: 30,
    difficulty: 'normal',
    rooms: { [roomId]: room },
    roomOrder: [roomId],
    startRoomId: roomId,
    bossRoomId: roomId,
  };
}
