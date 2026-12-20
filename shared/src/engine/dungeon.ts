import {
  getBossMonsterIdsForTier,
  getStandardMonsterIdsForTier,
} from '../data/monsters.js';
import type {
  BiomeId,
  Difficulty,
  DungeonGraph,
  DungeonProp,
  DungeonRoom,
  SessionDurationMinutes,
  TileCoord,
} from '../types/schema.js';
import type { Rng } from './rng.js';

const ROOM_NAMES = [
  'Sunken Entry Hall',
  'Lantern Crypt',
  'Pillared Ossuary',
  'Whispering Vault',
  'Flooded Cistern',
  'Ashen Antechamber',
];

const BOSS_ROOM_NAMES = ['Sanctum of the Dread Knight', 'Throne of Bones'];

const DUNGEON_TITLES = [
  'The Sunken Crypt of Vael',
  'Catacombs of the Ashen Crown',
  'Barrow of the Hollow King',
];

function buildRoomObstacles(width: number, height: number): TileCoord[] {
  const obstacles: TileCoord[] = [];
  for (let x = 0; x < width; x++) {
    obstacles.push({ x, y: 0 });
    obstacles.push({ x, y: height - 1 });
  }
  for (let y = 1; y < height - 1; y++) {
    obstacles.push({ x: 0, y });
    obstacles.push({ x: width - 1, y });
  }
  // Richer tactical cover clusters with wide flanking lanes across large rooms
  const midX = Math.floor(width / 2);
  const midY = Math.floor(height / 2);
  const leftCol = Math.max(4, midX - 4);
  const rightCol = Math.min(width - 5, midX + 4);

  obstacles.push(
    { x: leftCol, y: 2 },
    { x: leftCol, y: height - 3 },
    { x: rightCol, y: 2 },
    { x: rightCol, y: height - 3 },
  );

  // Central flanking pillars
  if (height >= 12) {
    obstacles.push(
      { x: midX - 1, y: midY - 2 },
      { x: midX + 1, y: midY + 2 },
    );
  }
  if (width >= 20) {
    obstacles.push(
      { x: midX, y: 2 },
      { x: midX, y: height - 3 },
    );
  }

  return obstacles;
}

function buildSpawns(width: number, height: number): {
  heroSpawns: TileCoord[];
  enemySpawns: TileCoord[];
} {
  const midY = Math.floor(height / 2);
  return {
    heroSpawns: [
      { x: 2, y: midY - 1 },
      { x: 2, y: midY },
      { x: 3, y: midY - 1 },
      { x: 3, y: midY },
      { x: 2, y: Math.min(height - 2, midY + 1) },
      { x: 3, y: Math.min(height - 2, midY + 1) },
    ],
    enemySpawns: [
      { x: width - 4, y: midY - 1 },
      { x: width - 4, y: midY },
      { x: width - 3, y: midY - 2 },
      { x: width - 3, y: midY + 1 },
      { x: width - 5, y: midY + 2 },
    ],
  };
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
      ? rng.int(3, 4)
      : durationMinutes === 60
        ? rng.int(5, 6)
        : durationMinutes === 120
          ? rng.int(8, 10)
          : durationMinutes === 240
            ? rng.int(12, 15)
            : rng.int(8, 12); // Multiday (0) — expansive delve with no forced cutoff
  const bossIdx = roomCount - 1;
  const standardPool = getStandardMonsterIdsForTier(tier);
  const bossPool = getBossMonsterIdsForTier(tier);
  const bossMonsterId =
    bossPool[rng.int(0, bossPool.length - 1)] ?? 'dread_knight';
  const title = DUNGEON_TITLES[rng.int(0, DUNGEON_TITLES.length - 1)] ?? DUNGEON_TITLES[0]!;

  const rooms: Record<string, DungeonRoom> = {};
  const roomOrder: string[] = [];

  for (let i = 0; i < roomCount; i++) {
    const id = `room_${i + 1}`;
    roomOrder.push(id);
    const isBoss = i === bossIdx;
    const isEntry = i === 0;
    const width = isBoss ? 22 : rng.int(18, 20);
    const height = isBoss ? 14 : rng.int(12, 13);
    const obstacles = buildRoomObstacles(width, height);
    const { heroSpawns, enemySpawns } = buildSpawns(width, height);

    const enemyCount = isBoss
      ? Math.max(1, Math.min(3, Math.ceil(partySize / 2)))
      : Math.max(2, Math.min(4, partySize));

    const monsterIds: string[] = [];
    if (isBoss) {
      monsterIds.push(bossMonsterId);
      for (let m = 1; m < enemyCount; m++) {
        monsterIds.push(
          standardPool[rng.int(0, standardPool.length - 1)] ?? 'skeleton_guard',
        );
      }
    } else if (!isEntry) {
      for (let m = 0; m < enemyCount; m++) {
        monsterIds.push(
          standardPool[rng.int(0, standardPool.length - 1)] ?? 'goblin_scout',
        );
      }
    } else if (tier === 1) {
      // Room 1 holds a quick warm-up pack so action arrives fast!
      monsterIds.push('goblin_scout', 'skeleton_guard');
    } else {
      for (let m = 0; m < 2; m++) {
        monsterIds.push(
          standardPool[rng.int(0, standardPool.length - 1)] ?? 'goblin_scout',
        );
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
      {
        id: `${id}_torch_mid`,
        kind: 'torch',
        label: 'Rune Brazier',
        x: Math.floor(width / 2),
        y: 1,
        interacted: false,
      },
      {
        id: `${id}_rubble`,
        kind: 'rubble',
        label: 'Shattered Pillars',
        x: Math.floor(width / 3),
        y: height - 2,
        interacted: false,
      },
    ];
    if (!isBoss) {
      props.push({
        id: `${id}_chest`,
        kind: 'chest',
        label: 'Ironbound Chest',
        x: Math.floor(width / 2),
        y: height - 2,
        interacted: false,
      });
    } else {
      props.push({
        id: `${id}_altar`,
        kind: 'altar',
        label: 'Cursed Altar',
        x: Math.floor(width / 2),
        y: Math.floor(height / 2),
        interacted: false,
      });
    }

    const doors =
      i < roomCount - 1
        ? [
            {
              id: `${id}_door_next`,
              targetRoomId: `room_${i + 2}`,
              label: i + 1 === bossIdx ? 'Boss Gate' : 'Iron Door',
              x: width - 1,
              y: Math.floor(height / 2),
              locked: false,
            },
          ]
        : [];

    const name = isBoss
      ? BOSS_ROOM_NAMES[rng.int(0, BOSS_ROOM_NAMES.length - 1)] ?? 'Boss Sanctum'
      : ROOM_NAMES[i % ROOM_NAMES.length] ?? `Chamber ${i + 1}`;

    rooms[id] = {
      id,
      name,
      index: i,
      roomType: isBoss ? 'boss' : isEntry ? 'entry' : i === 2 ? 'puzzle' : 'combat',
      width,
      height,
      obstacles,
      props,
      doors,
      heroSpawns,
      enemySpawns,
      monsterIds,
      cleared: false,
      visited: isEntry,
      inspected: false,
      looted: false,
      description: isBoss
        ? 'Ancient runes blaze across the sanctum floor as the dungeon overlord rises.'
        : isEntry
          ? 'Damp flagstones lead inward from the crypt entrance, echoing with faint footsteps.'
          : 'Torchlight flickers across carved pillars, scattered bones, and heavy ironwork.',
    };
  }

  return {
    id: `dungeon_${Date.now()}`,
    title,
    biome,
    targetDurationMinutes: durationMinutes,
    difficulty,
    rooms,
    roomOrder,
    startRoomId: roomOrder[0]!,
    bossRoomId: roomOrder[bossIdx]!,
  };
}

/** Returns true when elapsed time reaches >= 80% of target session duration. */
export function shouldSteerToBoss(
  elapsedSeconds: number,
  targetDurationMinutes: number,
): boolean {
  if (targetDurationMinutes <= 0) return false;
  return elapsedSeconds >= targetDurationMinutes * 60 * 0.8;
}
