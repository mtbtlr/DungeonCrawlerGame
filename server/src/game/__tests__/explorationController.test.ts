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

    const startRoom = f.room.dungeonGraph!.rooms[f.room.currentRoomId!]!;
    startRoom.cleared = true;
    const nextRoomId = startRoom.doors[0]!.targetRoomId;
    const nextRoom = f.room.dungeonGraph!.rooms[nextRoomId]!;
    nextRoom.cleared = false;
    nextRoom.monsterIds = ['goblin_scout'];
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

  it('bars unvisited forward doors while monsters live, allows retreat, and preserves cleared room state on backtracking', async () => {
    const f = makeFixture();
    const ctrl = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: f.emitter,
      rng: createSeededRng(7),
      onStartCombat: async (_r, opts) => {
        f.combatStarts.push(opts);
      },
    });
    const startRoom = f.room.dungeonGraph!.rooms[f.room.currentRoomId!]!;
    const nextRoomId = startRoom.doors[0]!.targetRoomId;
    const nextRoom = f.room.dungeonGraph!.rooms[nextRoomId]!;

    // Forward door to unvisited room blocked while living monsters exist!
    expect(startRoom.cleared).toBe(false);
    const blocked = ctrl.initiateEnterDoor(f.room, 'u1', nextRoomId);
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/defeat the monsters/i);

    // Clear start room, enter nextRoom, then backtrack to startRoom -> no respawn / no first-entry narration!
    startRoom.cleared = true;
    startRoom.looted = true;
    for (const p of startRoom.props) {
      if (p.kind === 'chest') p.interacted = true;
    }
    const enterRes = ctrl.initiateEnterDoor(f.room, 'u1', nextRoomId);
    expect(enterRes.ok).toBe(true);
    await vi.advanceTimersByTimeAsync(REACT_WINDOW_MS + 10);
    expect(f.room.currentRoomId).toBe(nextRoomId);
    expect(nextRoom.visited).toBe(true);

    // Retreat allowed even if nextRoom has monsters!
    nextRoom.cleared = false;
    nextRoom.monsterIds = ['goblin_scout'];
    const retreatRes = ctrl.initiateEnterDoor(f.room, 'u1', startRoom.id);
    expect(retreatRes.ok).toBe(true);
    f.combatStarts.length = 0;
    await vi.advanceTimersByTimeAsync(REACT_WINDOW_MS + 10);
    expect(f.room.currentRoomId).toBe(startRoom.id);
    expect(f.combatStarts).toHaveLength(0);
    expect(startRoom.cleared).toBe(true);
    expect(startRoom.looted).toBe(true);
    expect(f.logs.some((l) => l.text.includes(`returns to ${startRoom.name}`))).toBe(true);
  });

  it('supports Trap disarm/spring (non-lethal), Story lore boon once, and Treasure vault drops', async () => {
    const f = makeFixture();
    const graph = f.room.dungeonGraph!;
    const trapRoom = Object.values(graph.rooms).find((r) => r.roomType === 'trap')!;
    const storyRoom = Object.values(graph.rooms).find((r) => r.roomType === 'story')!;
    const treasureRoom = Object.values(graph.rooms).find((r) => r.roomType === 'treasure')!;

    // 1. Trap disarm success (high roll)
    f.room.currentRoomId = trapRoom.id;
    const xpBefore = f.room.characters['c1']!.xp;
    const ctrlPass = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: f.emitter,
      rng: { next: () => 0.99, int: () => 20, rollDice: () => ({ rolls: [6], total: 6 }) },
      onStartCombat: async () => {},
    });
    expect((await ctrlPass.disarmTrap(f.room, 'u1')).ok).toBe(true);
    expect(trapRoom.trap!.disarmed).toBe(true);
    expect(f.room.characters['c1']!.xp).toBeGreaterThan(xpBefore);
    expect((await ctrlPass.disarmTrap(f.room, 'u1')).ok).toBe(false);

    // 2. Trap disarm failure -> non-lethal chip damage (floor 1 HP)
    trapRoom.trap!.disarmed = false;
    trapRoom.trap!.triggered = false;
    f.room.characters['c1']!.currentHp = 2;
    const ctrlFail = new ExplorationController({
      ai: new MockAiDmProvider(),
      emitter: f.emitter,
      rng: { next: () => 0.01, int: () => 1, rollDice: () => ({ rolls: [6], total: 9 }) },
      onStartCombat: async () => {},
    });
    expect((await ctrlFail.disarmTrap(f.room, 'u1')).ok).toBe(true);
    expect(trapRoom.trap!.triggered).toBe(true);
    expect(f.room.characters['c1']!.currentHp).toBe(1);

    // 3. Story lore monument -> opens moral dilemma party vote, resolves once, second call rejected
    f.room.currentRoomId = storyRoom.id;
    f.room.characters['c1']!.currentHp = 5;
    f.room.characters['c1']!.currentMp = 1;
    expect((await ctrlPass.examineLore(f.room, 'u1')).ok).toBe(true);
    expect(f.room.activeDilemma).not.toBeNull();
    const healChoice =
      f.room.activeDilemma!.choices.find((c) => c.effectTag === 'heal' || c.effectTag === 'boon') ??
      f.room.activeDilemma!.choices[0]!;
    expect((await ctrlPass.castDilemmaVote(f.room, 'u1', healChoice.id)).ok).toBe(true);
    expect((await ctrlPass.castDilemmaVote(f.room, 'u2', healChoice.id)).ok).toBe(true);
    expect((await ctrlPass.castDilemmaVote(f.room, 'u3', healChoice.id)).ok).toBe(true);
    expect(storyRoom.storyDiscovered).toBe(true);
    if (healChoice.effectTag === 'heal' || healChoice.effectTag === 'boon') {
      expect(f.room.characters['c1']!.currentHp).toBeGreaterThan(5);
    }
    expect((await ctrlPass.examineLore(f.room, 'u1')).ok).toBe(false);

    // 4. Treasure room vault chest -> awards gold to EVERY hero
    f.room.currentRoomId = treasureRoom.id;
    const vaultChest = treasureRoom.props.find((p) => p.kind === 'chest')!;
    f.room.heroPositions['c1'] = { x: vaultChest.x - 1, y: vaultChest.y };
    const c2GoldBefore = f.room.characters['c2']!.gold;
    expect((await ctrlPass.interactWithProp(f.room, 'u1', vaultChest.id)).ok).toBe(true);
    expect(f.room.characters['c2']!.gold).toBeGreaterThanOrEqual(c2GoldBefore + 30);
    expect(treasureRoom.looted).toBe(true);
  });

  it('transitions rooms immediately without blocking on pending TTS synthesis', async () => {
    const f = makeFixture();
    let resolveTts!: (val: { audioBase64: string; mimeType: string }) => void;
    const pendingTts = new Promise<{ audioBase64: string; mimeType: string }>((res) => {
      resolveTts = res;
    });
    const slowAi = new MockAiDmProvider();
    vi.spyOn(slowAi, 'synthesizeSpeech').mockReturnValue(pendingTts);

    const ctrl = new ExplorationController({
      ai: slowAi,
      emitter: f.emitter,
      rng: createSeededRng(99),
      onStartCombat: async (_r, opts) => {
        f.combatStarts.push(opts);
      },
    });
    const startRoom = f.room.dungeonGraph!.rooms[f.room.currentRoomId!]!;
    startRoom.cleared = true;
    const nextRoomId = startRoom.doors[0]!.targetRoomId;

    const enter = ctrl.initiateEnterDoor(f.room, 'u1', nextRoomId);
    expect(enter.ok).toBe(true);
    await vi.advanceTimersByTimeAsync(REACT_WINDOW_MS + 10);

    // Room has ALREADY transitioned & hydrated/started combat while TTS is still pending!
    expect(f.room.currentRoomId).toBe(nextRoomId);
    const hydratedOrStarted =
      vi.mocked(f.emitter.broadcastHydrate).mock.calls.length > 0 || f.combatStarts.length > 0;
    expect(hydratedOrStarted).toBe(true);

    // Resolve TTS afterwards cleanly
    resolveTts({ audioBase64: 'QUJD', mimeType: 'audio/wav' });
    await Promise.resolve();
  });
});
