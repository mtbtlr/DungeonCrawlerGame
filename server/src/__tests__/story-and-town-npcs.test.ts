import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import type {
  ActionAck,
  ClientToServerEvents,
  RoomSnapshot,
  ServerToClientEvents,
} from '@dungeon/shared';
import { createApp } from '../app.js';
import { InMemoryStore } from '../persistence/store.js';
import { DevAuthVerifier } from '../persistence/auth.js';
import { MockAiDmProvider } from '../ai/mockAiProvider.js';
import { createSeededRng } from '@dungeon/shared';

type ClientSock = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(sock: ClientSock, event: keyof ServerToClientEvents, pred: (v: T) => boolean): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      sock.off(event as string, handler);
      reject(new Error(`Timed out waiting for ${String(event)}`));
    }, 5000);
    const handler = (val: T) => {
      if (pred(val)) {
        clearTimeout(timer);
        sock.off(event as string, handler);
        resolve(val);
      }
    };
    sock.on(event as string, handler);
  });
}

describe('story progression, moral dilemmas, Town NPCs & Tavern Brawls', () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let baseUrl = '';

  beforeAll(async () => {
    const store = new InMemoryStore();
    const auth = new DevAuthVerifier();
    const ai = new MockAiDmProvider();
    app = await createApp({
      store,
      auth,
      ai,
      originDelayMs: 60_000,
      actionDelayMs: 10,
    });
    const addr = await app.fastify.listen({ port: 0, host: '127.0.0.1' });
    baseUrl = addr;
  });

  afterAll(async () => {
    await app.close();
  });

  async function connectAndJoin(roomCode: string, token: string): Promise<{ sock: ClientSock; snap: RoomSnapshot }> {
    const sock: ClientSock = createClient(baseUrl, { transports: ['websocket'] });
    await new Promise<void>((res) => sock.on('connect', () => res()));
    const joined = await new Promise<ActionAck & { snapshot?: RoomSnapshot }>((res) =>
      sock.emit('player:join_room', { roomCode, idToken: token }, res),
    );
    expect(joined.ok).toBe(true);
    return { sock, snap: joined.snapshot! };
  }

  it('persists hero traits, preserves permanent origin across dungeons, unlocks NPC quests/clues, runs non-lethal brawl, and votes on Story Room dilemmas', async () => {
    const tv: ClientSock = createClient(baseUrl, { transports: ['websocket'] });
    await new Promise<void>((res) => tv.on('connect', () => res()));
    const created = await new Promise<ActionAck & { roomCode?: string }>((res) =>
      tv.emit('tv:create_room', res),
    );
    const roomCode = created.roomCode!;

    const { sock: p1 } = await connectAndJoin(roomCode, 'dev:p1:Host');
    const { sock: p2 } = await connectAndJoin(roomCode, 'dev:p2:Ally');

    await new Promise<ActionAck>((res) =>
      p1.emit(
        'host:configure',
        {
          roomCode,
          difficulty: 'normal',
          durationMinutes: 30,
          partyName: 'Ash Wardens',
          partyBond: 'fallen_guild',
          partyHook: 'We swear to avenge our burned guildhall.',
        },
        res,
      ),
    );

    const saved1 = await new Promise<ActionAck & { character?: { id: string } }>((res) =>
      p1.emit(
        'lobby:save_character',
        {
          roomCode,
          name: 'Bram',
          raceId: 'dwarf',
          classId: 'fighter',
          loreTrait: 'oathbound',
          loreHook: 'Carries his brother’s cracked shield.',
        },
        res,
      ),
    );
    expect(saved1.ok).toBe(true);
    const saved2 = await new Promise<ActionAck & { character?: { id: string } }>((res) =>
      p2.emit(
        'lobby:save_character',
        {
          roomCode,
          name: 'Lyra',
          raceId: 'elf',
          classId: 'wizard',
          loreTrait: 'exiled_scholar',
        },
        res,
      ),
    );
    expect(saved2.ok).toBe(true);

    await new Promise<ActionAck>((res) => p1.emit('lobby:set_ready', { roomCode, ready: true }, res));
    await new Promise<ActionAck>((res) => p2.emit('lobby:set_ready', { roomCode, ready: true }, res));
    const started = await new Promise<ActionAck>((res) => p1.emit('host:start_game', { roomCode }, res));
    expect(started.ok).toBe(true);

    const room = app.roomManager.rooms.get(roomCode)!;
    // Shows permanent backstory & town mission BEFORE entering Town Hub!
    expect(room.status).toBe('origin');
    expect(room.dungeonGraph).toBeNull();
    expect(room.originStory).toBeTruthy();
    expect(room.party?.originStory).toBe(room.originStory);
    const firstOrigin = room.party!.originStory;

    const enteredTown = await new Promise<ActionAck>((res) =>
      p1.emit('host:begin_exploration', { roomCode }, res),
    );
    expect(enteredTown.ok).toBe(true);
    expect(room.status).toBe('town');
    expect(room.party?.partyBond).toBe('fallen_guild');
    expect(room.characters[saved1.character!.id]?.loreTrait).toBe('oathbound');
    expect(room.town?.npcs?.length).toBeGreaterThanOrEqual(2);

    // 1. Town NPC 1 Lead + 1 React unlocks a special quest with unique relic reward
    const npcId = room.town!.npcs![0]!.id;
    const talkStart = await new Promise<ActionAck>((res) =>
      p1.emit('town:npc_talk_start', { roomCode, npcId }, res),
    );
    expect(talkStart.ok).toBe(true);

    const reactWindowReady = waitForEvent<RoomSnapshot>(
      p2,
      'room:hydrate',
      (s) => s.town?.activeDialogue?.phase === 'react_window',
    );
    const talkSub = await new Promise<ActionAck>((res) =>
      p1.emit('town:npc_talk_submit', { roomCode, npcId, attitude: 'bribe' }, res),
    );
    expect(talkSub.ok).toBe(true);
    await reactWindowReady;

    const reactStart = await new Promise<ActionAck>((res) =>
      p2.emit('town:npc_react_start', { roomCode }, res),
    );
    expect(reactStart.ok).toBe(true);

    const resolvedHydrate = waitForEvent<RoomSnapshot>(
      p1,
      'room:hydrate',
      (s) => s.town?.activeDialogue?.phase === 'resolved',
    );
    const reactSub = await new Promise<ActionAck>((res) =>
      p2.emit('town:npc_react_submit', { roomCode, text: 'I toss an extra silver coin!' }, res),
    );
    expect(reactSub.ok).toBe(true);
    const afterQuestSnap = await resolvedHydrate;
    const specialQuest = afterQuestSnap.town?.quests.find((q) => q.isSpecial && q.uniqueReward);
    expect(specialQuest).toBeDefined();
    expect(afterQuestSnap.storyState?.specialQuests.length).toBe(1);

    await new Promise<ActionAck>((res) => p1.emit('town:npc_close', { roomCode }, res));

    // 2. Provoking an NPC starts a non-lethal Tavern Brawl; defeat returns to Town at 1 HP (no wipe!)
    const npc2 = room.town!.npcs![1]!;
    const brawlHydrate = waitForEvent<RoomSnapshot>(
      p1,
      'room:hydrate',
      (s) => s.status === 'combat' && s.isTownBrawl === true,
    );
    // Use direct controller call for instant deterministic brawl trigger without waiting 3s timer
    room.players.get('p2')!.connected = false;
    await app.roomManager.town.submitNpcTalk(room, 'p1', {
      npcId: npc2.id,
      attitude: 'provoke',
    });
    room.players.get('p2')!.connected = true;
    await brawlHydrate;
    expect(room.dungeonGraph?.biome).toBe('tavern_brawl');
    expect(room.town?.brawlUsed).toBe(true);

    // Simulate party defeated in Tavern Brawl -> must return to Town at 1 HP, NOT wipe
    for (const u of Object.values(room.combat!.units)) {
      if (u.kind === 'hero') {
        u.hp = 0;
        u.isDowned = true;
      }
    }
    const afterBrawlLoss = waitForEvent<RoomSnapshot>(
      p1,
      'room:hydrate',
      (s) => s.status === 'town' && !s.isTownBrawl,
    );
    await (app.roomManager.combat as unknown as { handleWipe: (r: typeof room) => Promise<void> }).handleWipe(room);
    const townAgain = await afterBrawlLoss;
    expect(townAgain.status).toBe('town');
    expect(townAgain.combat).toBeNull();
    expect(Object.values(townAgain.characters).every((c) => c.currentHp >= 1)).toBe(true);

    // Repeat provoke in same Town visit MUST NOT trigger a second brawl (downgraded to clue)
    room.players.get('p2')!.connected = false;
    await app.roomManager.town.submitNpcTalk(room, 'p1', {
      npcId: npc2.id,
      attitude: 'provoke',
    });
    room.players.get('p2')!.connected = true;
    expect(room.status).toBe('town');
    expect(room.isTownBrawl).toBe(false);

    // 3. Embark on Dungeon 1 (generates permanent Origin Story)
    await new Promise<ActionAck>((res) =>
      p1.emit('town:select_quest', { roomCode, questId: specialQuest!.id }, res),
    );
    await new Promise<ActionAck>((res) => p1.emit('town:set_ready', { roomCode, ready: true }, res));
    await new Promise<ActionAck>((res) => p2.emit('town:set_ready', { roomCode, ready: true }, res));
    const embarked1 = await new Promise<ActionAck>((res) => p1.emit('town:embark', { roomCode }, res));
    expect(embarked1.ok).toBe(true);
    expect(room.party!.originStory).toBe(firstOrigin);

    // Skip to exploration & test Story Room Moral Dilemma Party Vote (tie-break to initiator!)
    await new Promise<ActionAck>((res) => p1.emit('host:begin_exploration', { roomCode }, res));
    const storyRoom = Object.values(room.dungeonGraph!.rooms).find((r) => r.roomType === 'story');
    if (storyRoom) {
      room.currentRoomId = storyRoom.id;
      const open = await app.roomManager.exploration.examineLore(room, 'p1');
      expect(open.ok).toBe(true);
      expect(room.activeDilemma).not.toBeNull();
      const [cA, cB] = room.activeDilemma!.choices;
      // Tie: initiator p1 votes cB, p2 votes cA -> cB wins!
      await new Promise<ActionAck>((res) => p1.emit('explore:dilemma_vote', { roomCode, choiceId: cB!.id }, res));
      await new Promise<ActionAck>((res) => p2.emit('explore:dilemma_vote', { roomCode, choiceId: cA!.id }, res));
      expect(room.activeDilemma).toBeNull();
      expect(storyRoom.storyDiscovered).toBe(true);
      expect(room.party!.storyState!.decisions.at(-1)?.chosenLabel).toBe(cB!.label);
    }

    // 4. Victory awards special quest unique relic & Visit Town preserves permanent origin on Dungeon 2!
    room.status = 'victory';
    await new Promise<ActionAck>((res) =>
      p1.emit('host:session_action', { roomCode, action: 'visit_town' }, res),
    );
    const relicId = specialQuest!.uniqueReward!.equipmentId;
    expect(room.characters[saved1.character!.id]!.inventory.some((i) => i.itemId === `equip:${relicId}`)).toBe(true);
    expect(room.party!.storyState!.unlockedRelics).toContain(relicId);

    // Embark on Dungeon 2 -> permanent originStory MUST stay identical!
    await new Promise<ActionAck>((res) => p1.emit('town:set_ready', { roomCode, ready: true }, res));
    await new Promise<ActionAck>((res) => p2.emit('town:set_ready', { roomCode, ready: true }, res));
    await new Promise<ActionAck>((res) => p1.emit('town:embark', { roomCode }, res));
    expect(room.party!.originStory).toBe(firstOrigin);

    p1.disconnect();
    p2.disconnect();
    tv.disconnect();
  });

  it('unlocks Nemesis Showdown at trail threshold and seeds a next-tier Nemesis upon victory', async () => {
    const tv: ClientSock = createClient(baseUrl, { transports: ['websocket'] });
    await new Promise<void>((res) => tv.on('connect', () => res()));
    const created = await new Promise<ActionAck & { roomCode?: string }>((res) =>
      tv.emit('tv:create_room', res),
    );
    const roomCode = created.roomCode!;
    const { sock: p1 } = await connectAndJoin(roomCode, 'dev:p3:Solo');

    await new Promise<ActionAck>((res) =>
      p1.emit('host:configure', { roomCode, difficulty: 'normal', durationMinutes: 30, partyName: 'Nemesis Hunters' }, res),
    );
    await new Promise<ActionAck>((res) =>
      p1.emit('lobby:save_character', { roomCode, name: 'Vael', raceId: 'human', classId: 'paladin' }, res),
    );
    await new Promise<ActionAck>((res) => p1.emit('lobby:set_ready', { roomCode, ready: true }, res));
    await new Promise<ActionAck>((res) => p1.emit('host:start_game', { roomCode }, res));

    const room = app.roomManager.rooms.get(roomCode)!;
    expect(room.status).toBe('origin');
    await new Promise<ActionAck>((res) => p1.emit('host:begin_exploration', { roomCode }, res));
    expect(room.status).toBe('town');
    const oldNem = room.party!.storyState!.nemesis;
    room.party!.storyState!.nemesis.trailProgress = oldNem.trailThreshold;
    await app.roomManager.town.enterTown(room, { silent: true });

    const showdown = room.town!.quests.find((q) => q.isNemesisShowdown);
    expect(showdown).toBeDefined();

    await new Promise<ActionAck>((res) => p1.emit('town:select_quest', { roomCode, questId: showdown!.id }, res));
    await new Promise<ActionAck>((res) => p1.emit('town:set_ready', { roomCode, ready: true }, res));
    await new Promise<ActionAck>((res) => p1.emit('town:embark', { roomCode }, res));

    room.status = 'victory';
    await new Promise<ActionAck>((res) => p1.emit('host:session_action', { roomCode, action: 'visit_town' }, res));

    const nextNem = room.party!.storyState!.nemesis;
    expect(nextNem.defeatedCount).toBe(1);
    expect(nextNem.arcNumber).toBe(oldNem.arcNumber + 1);
    expect(nextNem.tier).toBeGreaterThanOrEqual(2);
    expect(nextNem.id).not.toBe(oldNem.id);
    expect(createSeededRng(1)).toBeDefined();
    vi.clearAllTimers();

    p1.disconnect();
    tv.disconnect();
  });
});
