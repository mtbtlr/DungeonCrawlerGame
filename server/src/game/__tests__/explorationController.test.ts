import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSeededRng,
  createStarterCharacter,
  generateDungeonGraph,
  type LogEntry,
} from '@dungeon/shared';
import { MockAiDmProvider } from '../../ai/mockAiProvider.js';
import {
  ExplorationController,
  REACT_WINDOW_MS,
} from '../explorationController.js';
import {
  createIdleVoiceState,
  type ActiveRoom,
  type RoomEmitter,
} from '../types.js';

function makeFixture() {
  const logs: LogEntry[] = [];
  const toasts: string[] = [];
  const skillChecks: unknown[] = [];
  const combatStarts: Array<{ isAmbush: boolean; reason?: string }> = [];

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
    emitSkillCheck: (_room, r) => skillChecks.push(r),
    emitTts: vi.fn(),
    emitCombatState: vi.fn(),
    emitActionEvent: vi.fn(),
    emitGhosts: vi.fn(),
    emitOverkillPrompt: vi.fn(),
    emitVictory: vi.fn(),
    emitReaction: vi.fn(),
    toastToUid: (_room, _uid, msg) => toasts.push(msg),
    persist: vi.fn().mockResolvedValue(undefined),
  };

  const graph = generateDungeonGraph(30, 'normal', createSeededRng(10), 3);
  const c1 = createStarterCharacter({
    id: 'c1',
    ownerUid: 'u1',
    name: 'Bram',
    raceId: 'human',
    classId: 'fighter',
  });
  const c2 = createStarterCharacter({
    id: 'c2',
    ownerUid: 'u2',
    name: 'Lyra',
    raceId: 'elf',
    classId: 'rogue',
  });
  const c3 = createStarterCharacter({
    id: 'c3',
    ownerUid: 'u3',
    name: 'Kael',
    raceId: 'dwarf',
    classId: 'wizard',
  });

  const room: ActiveRoom = {
    sessionId: 's1',
    roomCode: 'CRYPT7',
    partyId: 'p1',
    party: null,
    hostUid: 'u1',
    tvSocketId: 'tv1',
    tvConnected: true,
    tvAudioUnlocked: true,
    status: 'exploring',
    pausedFromStatus: null,
    difficulty: 'normal',
    targetDurationMinutes: 30,
    startedAtMs: Date.now(),
    elapsedSeconds: 0,
    originStory: 'Test',
    recapText: null,
    players: new Map([
      ['u1', { uid: 'u1', displayName: 'U1', characterId: 'c1', characterName: 'Bram', raceId: 'human', classId: 'fighter', ready: true, isHost: true, connected: true }],
      ['u2', { uid: 'u2', displayName: 'U2', characterId: 'c2', characterName: 'Lyra', raceId: 'elf', classId: 'rogue', ready: true, isHost: false, connected: true }],
      ['u3', { uid: 'u3', displayName: 'U3', characterId: 'c3', characterName: 'Kael', raceId: 'dwarf', classId: 'wizard', ready: true, isHost: false, connected: true }],
    ]),
    socketToUid: new Map(),
    lastReactionMs: new Map(),
    nextJoinOrder: 4,
    characters: { c1, c2, c3 },
    dungeonGraph: graph,
    currentRoomId: graph.startRoomId,
    heroPositions: { c1: { x: 2, y: 5 }, c2: { x: 2, y: 6 }, c3: { x: 3, y: 5 } },
    explorationVoice: createIdleVoiceState(),
    combat: null,
    town: null,
    logEntries: [],
    pendingPerkCharacterIds: new Set(),
    pendingPerkLevels: {},
    voiceTimer: null,
    planningTimer: null,
    overkillTimer: null,
    originTimer: null,
  };

  return { room, logs, toasts, skillChecks, combatStarts, emitter };
}

describe('ExplorationController — 3s +1 React & Rest', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('resolves Lead action automatically after 3s with no Reactor', async () => {
    const f = makeFixture();
    const ctrl = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: f.emitter,
      rng: createSeededRng(1),
      onStartCombat: async (_r, opts) => {
        f.combatStarts.push(opts);
      },
    });

    const start = ctrl.submitLeadAction(f.room, 'u1', 'chip', 'Inspect');
    expect(start.ok).toBe(true);
    expect(f.room.explorationVoice.phase).toBe('react_window');

    await vi.advanceTimersByTimeAsync(REACT_WINDOW_MS + 10);
    expect(f.room.explorationVoice.phase).toBe('idle');
    expect(f.skillChecks).toHaveLength(1);
    expect(
      f.logs.some(
        (l) => l.kind === 'narration' && (l.text.startsWith('SUCCESS:') || l.text.startsWith('FAILED:')),
      ),
    ).toBe(true);
    expect(f.room.dungeonGraph!.rooms[f.room.currentRoomId!]!.inspected).toBe(true);

    // Duplicate Inspect chip is rejected once room is already inspected!
    const repeatInspect = ctrl.submitLeadAction(f.room, 'u1', 'chip', 'Inspect the room carefully');
    expect(repeatInspect.ok).toBe(false);
    expect(repeatInspect.error).toMatch(/already inspected/i);
  });

  it('enforces strict 1 Lead + 1 Reactor and rejects a third player', async () => {
    const f = makeFixture();
    const ctrl = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: f.emitter,
      rng: createSeededRng(2),
      onStartCombat: async (_r, opts) => {
        f.combatStarts.push(opts);
      },
    });

    expect(ctrl.startLeadVoice(f.room, 'u1').ok).toBe(true);
    // Simultaneous press during lead_capturing reserves u2!
    expect(ctrl.claimReact(f.room, 'u2').ok).toBe(true);
    // Third player u3 MUST be rejected
    const third = ctrl.claimReact(f.room, 'u3');
    expect(third.ok).toBe(false);
    expect(f.toasts).toHaveLength(1);

    await ctrl.submitLeadVoice(f.room, 'u1', 'AAAA', 'audio/webm');
    expect(f.room.explorationVoice.phase).toBe('react_capturing');
    await ctrl.submitReactText(f.room, 'u2', 'I grab his cloak to hold him back!');
    expect(f.room.explorationVoice.phase).toBe('idle');
    expect(f.skillChecks).toHaveLength(1); // opposed check triggered!
  });

  it('pauses door transition on +1 React and auto-enters after 3s otherwise', async () => {
    const f = makeFixture();
    const ctrl = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: f.emitter,
      rng: createSeededRng(3),
      onStartCombat: async (_r, opts) => {
        f.combatStarts.push(opts);
      },
    });

    const nextRoomId = f.room.dungeonGraph!.rooms[f.room.currentRoomId!]!.doors[0]!.targetRoomId;
    expect(ctrl.initiateEnterDoor(f.room, 'u1', nextRoomId).ok).toBe(true);
    expect(ctrl.claimReact(f.room, 'u2').ok).toBe(true);
    expect(f.room.currentRoomId).toBe('room_1'); // paused for prep!
    expect(f.room.explorationVoice.phase).toBe('idle');

    // Retry unopposed -> moves party after 3s
    expect(ctrl.initiateEnterDoor(f.room, 'u1', nextRoomId).ok).toBe(true);
    await vi.advanceTimersByTimeAsync(REACT_WINDOW_MS + 10);
    expect(f.room.currentRoomId).toBe(nextRoomId);
    expect(f.combatStarts).toHaveLength(1);
  });

  it('restores 25% HP/MP on safe Dungeon Rest and ambushes when roll < ambushChance', async () => {
    const fSafe = makeFixture();
    fSafe.room.characters['c1']!.currentHp = 10;
    fSafe.room.characters['c1']!.currentMp = 1;
    const ctrlSafe = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: fSafe.emitter,
      rng: { next: () => 0.9, int: () => 1, rollDice: () => ({ rolls: [1], total: 1 }) },
      onStartCombat: async (_r, opts) => {
        fSafe.combatStarts.push(opts);
      },
    });
    const safeRes = await ctrlSafe.attemptDungeonRest(fSafe.room);
    expect(safeRes.ambushed).toBe(false);
    expect(fSafe.room.characters['c1']!.currentHp).toBeGreaterThan(10);
    expect(fSafe.room.characters['c1']!.currentMp).toBeGreaterThan(1);

    const fAmbush = makeFixture();
    const ctrlAmbush = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: fAmbush.emitter,
      rng: { next: () => 0.05, int: () => 0, rollDice: () => ({ rolls: [1], total: 1 }) },
      onStartCombat: async (_r, opts) => {
        fAmbush.combatStarts.push(opts);
      },
    });
    const ambRes = await ctrlAmbush.attemptDungeonRest(fAmbush.room);
    expect(ambRes.ambushed).toBe(true);
    expect(fAmbush.combatStarts).toHaveLength(1);
    expect(fAmbush.combatStarts[0]?.isAmbush).toBe(true);
  });

  it('cancels lead voice cleanly when phone mic fails or aborts', () => {
    const f = makeFixture();
    const ctrl = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: f.emitter,
      rng: createSeededRng(4),
      onStartCombat: async (_r, opts) => {
        f.combatStarts.push(opts);
      },
    });
    expect(ctrl.startLeadVoice(f.room, 'u1').ok).toBe(true);
    expect(f.room.explorationVoice.phase).toBe('lead_capturing');
    ctrl.cancelLeadVoice(f.room, 'u1');
    expect(f.room.explorationVoice.phase).toBe('idle');
    expect(f.room.explorationVoice.lead).toBeNull();
  });

  it('enforces prop adjacency for opening chests and allows free exploration movement', async () => {
    const f = makeFixture();
    const ctrl = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: f.emitter,
      rng: createSeededRng(5),
      onStartCombat: async (_r, opts) => {
        f.combatStarts.push(opts);
      },
    });
    const room = f.room.dungeonGraph!.rooms[f.room.currentRoomId!]!;
    const chest = room.props.find((p) => p.kind === 'chest')!;

    // Far away -> rejected!
    const tooFar = await ctrl.interactWithProp(f.room, 'u1', chest.id);
    expect(tooFar.ok).toBe(false);
    expect(tooFar.error).toMatch(/walk next to/i);

    // Wall tile -> blocked!
    expect(ctrl.moveExploringHero(f.room, 'u1', { x: 0, y: 0 }).ok).toBe(false);

    // Move right next to chest -> opens & awards gold + marks room looted!
    const moveOk = ctrl.moveExploringHero(f.room, 'u1', { x: chest.x - 1, y: chest.y });
    expect(moveOk.ok).toBe(true);
    const goldBefore = f.room.characters['c1']!.gold;
    const opened = await ctrl.interactWithProp(f.room, 'u1', chest.id);
    expect(opened.ok).toBe(true);
    expect(f.room.characters['c1']!.gold).toBeGreaterThan(goldBefore);
    expect(chest.interacted).toBe(true);
    expect(room.looted).toBe(true);

    // Trying to re-open the same chest fails cleanly
    expect((await ctrl.interactWithProp(f.room, 'u1', chest.id)).ok).toBe(false);
  });
});
