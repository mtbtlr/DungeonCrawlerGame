import { describe, expect, it, vi } from 'vitest';
import {
  createCharacterAtLevel,
  type LogEntry,
} from '@dungeon/shared';
import { TownController } from '../townController.js';
import { createIdleVoiceState, type ActiveRoom, type RoomEmitter } from '../types.js';

function makeTownFixture() {
  const logs: LogEntry[] = [];
  const emitter: RoomEmitter = {
    broadcastHydrate: vi.fn(),
    appendLog: (_room, entry) => {
      const full: LogEntry = {
        id: `${logs.length + 1}`,
        timestamp: new Date().toISOString(),
        ...entry,
      };
      logs.push(full);
      return full;
    },
    emitVoiceState: vi.fn(),
    emitSkillCheck: vi.fn(),
    emitTts: vi.fn(),
    emitCombatState: vi.fn(),
    emitActionEvent: vi.fn(),
    emitVictory: vi.fn(),
    emitReaction: vi.fn(),
    toastToUid: vi.fn(),
    persist: vi.fn().mockResolvedValue(undefined),
  };

  const c1 = createCharacterAtLevel({
    id: 'c1',
    ownerUid: 'u1',
    name: 'Bram',
    raceId: 'half_orc',
    classId: 'fighter',
    targetLevel: 7,
  }).character;
  const c2 = createCharacterAtLevel({
    id: 'c2',
    ownerUid: 'u2',
    name: 'Lyra',
    raceId: 'elf',
    classId: 'wizard',
    targetLevel: 7,
  }).character;

  c1.currentHp = 10;
  c1.currentMp = 1;
  c1.relentlessUsedInDungeon = true;
  c1.gold = 300;
  c2.currentHp = 0; // Downed!
  c2.gold = 10; // Low gold for rejection test

  const room: ActiveRoom = {
    sessionId: 's1',
    roomCode: 'TOWN01',
    partyId: 'p1',
    party: {
      id: 'p1',
      name: 'Dawnbreakers',
      originStory: 'Formed at dawn.',
      memberIds: ['c1', 'c2'],
      memberUids: ['u1', 'u2'],
      difficulty: 'normal',
      campaignLog: ['Cleared Sunken Crypt'],
      completedDungeons: 1,
      tier: 2,
      townState: { unlocked: true },
      updatedAt: new Date().toISOString(),
    },
    hostUid: 'u1',
    tvSocketId: 'tv1',
    tvConnected: true,
    tvAudioUnlocked: true,
    status: 'victory',
    pausedFromStatus: null,
    difficulty: 'normal',
    targetDurationMinutes: 60,
    startedAtMs: null,
    elapsedSeconds: 0,
    originStory: null,
    recapText: null,
    players: new Map([
      ['u1', { uid: 'u1', displayName: 'U1', characterId: 'c1', characterName: 'Bram', raceId: 'half_orc', classId: 'fighter', ready: false, isHost: true, connected: true }],
      ['u2', { uid: 'u2', displayName: 'U2', characterId: 'c2', characterName: 'Lyra', raceId: 'elf', classId: 'wizard', ready: false, isHost: false, connected: true }],
    ]),
    socketToUid: new Map(),
    lastReactionMs: new Map(),
    nextJoinOrder: 3,
    characters: { c1, c2 },
    dungeonGraph: null,
    currentRoomId: null,
    heroPositions: {},
    explorationVoice: createIdleVoiceState(),
    combat: null,
    town: null,
    logEntries: [],
    pendingPerkCharacterIds: new Set(),
    pendingPerkLevels: {},
    voiceTimer: null,
    originTimer: null,
  };

  return { room, logs, emitter };
}

describe('TownController', () => {
  it('enters Town Hub at Tier 2 with 3 quests and class-matched markets, and Inn restores 100% safely', async () => {
    const f = makeTownFixture();
    const ctrl = new TownController({ emitter: f.emitter });
    const town = await ctrl.enterTown(f.room, { shopSeed: 'seed-1' });

    expect(f.room.status).toBe('town');
    expect(town.tier).toBe(2);
    expect(town.quests).toHaveLength(3);
    expect(town.marketByCharacterId['c1']!.length).toBeGreaterThan(0);
    expect(town.marketByCharacterId['c2']!.length).toBeGreaterThan(0);

    const rest = await ctrl.innRest(f.room, 'u1');
    expect(rest.ok).toBe(true);
    expect(f.room.characters['c1']!.currentHp).toBe(f.room.characters['c1']!.maxHp);
    expect(f.room.characters['c1']!.currentMp).toBe(f.room.characters['c1']!.maxMp);
    expect(f.room.characters['c1']!.relentlessUsedInDungeon).toBe(false);
    expect(f.room.characters['c2']!.currentHp).toBe(f.room.characters['c2']!.maxHp);
  });

  it('supports concurrent purchases, rejects insufficient gold, and sells unequipped bag items', async () => {
    const f = makeTownFixture();
    const ctrl = new TownController({ emitter: f.emitter });
    const town = await ctrl.enterTown(f.room, { shopSeed: 'seed-2' });

    const c1Item = town.marketByCharacterId['c1']!.find((l) => l.itemKind === 'equipment')!;
    const c2Expensive = town.marketByCharacterId['c2']!.find((l) => l.price > 10)!;
    const c1GoldBefore = f.room.characters['c1']!.gold;

    // Concurrent calls in same tick
    const [r1, r2] = await Promise.all([
      ctrl.buyItem(f.room, 'u1', c1Item.listingId),
      ctrl.buyItem(f.room, 'u2', c2Expensive.listingId),
    ]);
    expect(r1.ok).toBe(true);
    expect(f.room.characters['c1']!.gold).toBe(c1GoldBefore - c1Item.price);
    expect(f.room.characters['c1']!.inventory.some((s) => s.itemId === `equip:${c1Item.itemId}`)).toBe(true);

    expect(r2.ok).toBe(false);
    expect(r2.error).toMatch(/need/i);
    expect(f.room.characters['c2']!.gold).toBe(10);

    // Sell back the unequipped equipment item
    const sell = await ctrl.sellItem(f.room, 'u1', `equip:${c1Item.itemId}`);
    expect(sell.ok).toBe(true);
    expect(sell.goldGained).toBe(Math.floor(c1Item.price * 0.5));
    expect(f.room.characters['c1']!.gold).toBe(c1GoldBefore - c1Item.price + sell.goldGained!);
  });

  it('gates Quest Board embarkation on Host authority and all players Ready', async () => {
    const f = makeTownFixture();
    const ctrl = new TownController({ emitter: f.emitter });
    const town = await ctrl.enterTown(f.room, { shopSeed: 'seed-3' });

    expect((await ctrl.selectQuest(f.room, 'u2', { questId: town.quests[1]!.id })).ok).toBe(false);
    expect((await ctrl.selectQuest(f.room, 'u1', { questId: town.quests[1]!.id, durationMinutes: 120 })).ok).toBe(true);
    expect(f.room.targetDurationMinutes).toBe(120);

    const launchFn = vi.fn().mockResolvedValue({ ok: true });
    expect((await ctrl.embark(f.room, 'u1', launchFn)).ok).toBe(false); // not ready

    f.room.pendingPerkLevels['c2'] = [4];
    expect(ctrl.setReady(f.room, 'u2', true).ok).toBe(false); // blocked by pending perk
    delete f.room.pendingPerkLevels['c2'];

    expect(ctrl.setReady(f.room, 'u1', true).ok).toBe(true);
    expect(ctrl.setReady(f.room, 'u2', true).ok).toBe(true);
    expect((await ctrl.embark(f.room, 'u1', launchFn)).ok).toBe(true);
    expect(launchFn).toHaveBeenCalledOnce();
    const chosenQuest = town.quests[1]!;
    expect(chosenQuest.biomeId).toBeTruthy();
    expect(launchFn).toHaveBeenCalledWith(
      expect.objectContaining({
        id: chosenQuest.id,
        title: chosenQuest.title,
        hook: chosenQuest.hook,
        biomeId: chosenQuest.biomeId,
      }),
    );
  });
});
