import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import {
  CLASS_DEFS,
  type ClientToServerEvents,
  type RoomSnapshot,
  type ServerToClientEvents,
  type TtsPayload,
} from '@dungeon/shared';
import { createApp } from '../app.js';
import { InMemoryStore } from '../persistence/store.js';
import { DevAuthVerifier } from '../persistence/auth.js';
import { MockAiDmProvider } from '../ai/mockAiProvider.js';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function connectClient(baseUrl: string): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const s: TestSocket = ioClient(baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
}

function waitForHydrate(
  socket: TestSocket,
  predicate: (snap: RoomSnapshot) => boolean,
  timeoutMs = 5000,
): Promise<RoomSnapshot> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('room:hydrate', handler);
      reject(new Error('Timed out waiting for matching room:hydrate'));
    }, timeoutMs);
    const handler = (snap: RoomSnapshot) => {
      if (predicate(snap)) {
        clearTimeout(timer);
        socket.off('room:hydrate', handler);
        resolve(snap);
      }
    };
    socket.on('room:hydrate', handler);
  });
}

describe('Campaigns & Progression End-to-End Flow', () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let baseUrl: string;

  beforeAll(async () => {
    app = await createApp({
      store: new InMemoryStore(),
      auth: new DevAuthVerifier(),
      ai: new MockAiDmProvider(),
      originDelayMs: 40,
      actionDelayMs: 0,
    });
    await app.fastify.listen({ port: 0, host: '127.0.0.1' });
    const addr = app.fastify.server.address();
    if (!addr || typeof addr === 'string') throw new Error('No listening address');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs victory -> Town Hub -> Inn -> simultaneous Market -> Tier 2 Quest Board -> Pause/Save -> Resume w/ AI recap -> Drop-In Lv 9 w/ queued perks', async () => {
    const tv = await connectClient(baseUrl);
    const host = await connectClient(baseUrl);
    const p2 = await connectClient(baseUrl);

    const ttsEvents: TtsPayload[] = [];
    tv.on('tv:tts', (payload) => ttsEvents.push(payload));

    const created = await new Promise<{ ok: boolean; roomCode?: string }>((resolve) => {
      tv.emit('tv:create_room', resolve);
    });
    expect(created.ok).toBe(true);
    const roomCode = created.roomCode!;
    tv.emit('tv:audio_unlocked', { unlocked: true });

    await new Promise<{ ok: boolean }>((r) =>
      host.emit('player:join_room', { roomCode, idToken: 'dev:h1:Alice:google' }, r),
    );
    await new Promise<{ ok: boolean }>((r) =>
      p2.emit('player:join_room', { roomCode, idToken: 'dev:p2:Bob:password' }, r),
    );

    // Configure Multiday (duration 0)
    const cfg = await new Promise<{ ok: boolean }>((r) =>
      host.emit(
        'host:configure',
        { roomCode, difficulty: 'normal', durationMinutes: 0, partyName: 'Sunblade Co.' },
        r,
      ),
    );
    expect(cfg.ok).toBe(true);

    for (const [sock, name, raceId, classId] of [
      [host, 'Alice', 'human', 'fighter'],
      [p2, 'Bob', 'elf', 'wizard'],
    ] as const) {
      await new Promise<{ ok: boolean }>((r) =>
        sock.emit('lobby:save_character', { roomCode, name, raceId, classId }, r),
      );
      await new Promise<{ ok: boolean }>((r) =>
        sock.emit('lobby:set_ready', { roomCode, ready: true }, r),
      );
    }

    // Start game enters Town Hub first with random starting gold [25, 55]
    const initialTownReady = waitForHydrate(tv, (s) => s.status === 'town' && s.town !== null, 4000);
    expect((await new Promise<{ ok: boolean }>((r) => host.emit('host:start_game', { roomCode }, r))).ok).toBe(true);
    const initialTownSnap = await initialTownReady;
    const liveRoom = app.roomManager.rooms.get(roomCode)!;
    for (const c of Object.values(initialTownSnap.characters)) {
      expect(c.gold).toBeGreaterThanOrEqual(25);
      expect(c.gold).toBeLessThanOrEqual(55);
    }

    // Random starting gold is enough to buy a potion in the Town Market
    const starterCharId = liveRoom.players.get('h1')!.characterId!;
    const potionListing = initialTownSnap.town!.marketByCharacterId[starterCharId]!.find(
      (l) => l.itemKind === 'consumable' && l.itemId === 'minor_health_potion',
    )!;
    expect(potionListing).toBeDefined();
    expect(liveRoom.characters[starterCharId]!.gold).toBeGreaterThanOrEqual(potionListing.price);
    const buyPotion = await new Promise<{ ok: boolean }>((r) =>
      host.emit('town:buy_item', { roomCode, listingId: potionListing.listingId }, r),
    );
    expect(buyPotion.ok).toBe(true);

    // Ready up and embark into Dungeon 1
    for (const s of [host, p2]) {
      expect((await new Promise<{ ok: boolean }>((r) => s.emit('town:set_ready', { roomCode, ready: true }, r))).ok).toBe(true);
    }
    const exploringReady = waitForHydrate(tv, (s) => s.status === 'exploring', 4000);
    expect((await new Promise<{ ok: boolean }>((r) => host.emit('town:embark', { roomCode }, r))).ok).toBe(true);
    await exploringReady;

    // Simulate victory at Level 9 with plenty of gold for Tier 2 shopping
    for (const c of Object.values(liveRoom.characters)) {
      c.level = 9;
      c.gold = 500;
      c.currentHp = 5;
      c.currentMp = 0;
      c.relentlessUsedInDungeon = true;
    }
    liveRoom.status = 'victory';

    // 1. Enter Town Hub
    const townHydrated = waitForHydrate(tv, (s) => s.status === 'town' && s.town !== null, 4000);
    const visitTown = await new Promise<{ ok: boolean }>((r) =>
      host.emit('host:session_action', { roomCode, action: 'visit_town' }, r),
    );
    expect(visitTown.ok).toBe(true);
    const townSnap = await townHydrated;
    expect(townSnap.town?.tier).toBe(2);
    expect(townSnap.campaignLog.length).toBeGreaterThanOrEqual(1);

    // 2. Inn restores 100% HP/MP with zero ambush risk
    const innRes = await new Promise<{ ok: boolean }>((r) =>
      host.emit('town:inn_rest', { roomCode }, r),
    );
    expect(innRes.ok).toBe(true);
    for (const c of Object.values(liveRoom.characters)) {
      expect(c.currentHp).toBe(c.maxHp);
      expect(c.currentMp).toBe(c.maxMp);
      expect(c.relentlessUsedInDungeon).toBe(false);
    }

    // 3. Simultaneous personal Market purchases by both players
    const hostCharId = liveRoom.players.get('h1')!.characterId!;
    const p2CharId = liveRoom.players.get('p2')!.characterId!;
    const hostListing = townSnap.town!.marketByCharacterId[hostCharId]![0]!;
    const p2Listing = townSnap.town!.marketByCharacterId[p2CharId]![0]!;

    const [b1, b2] = await Promise.all([
      new Promise<{ ok: boolean }>((r) =>
        host.emit('town:buy_item', { roomCode, listingId: hostListing.listingId }, r),
      ),
      new Promise<{ ok: boolean }>((r) =>
        p2.emit('town:buy_item', { roomCode, listingId: p2Listing.listingId }, r),
      ),
    ]);
    expect(b1.ok).toBe(true);
    expect(b2.ok).toBe(true);

    // 4. Friend drops into the Level 9 Town Hub -> matched to Lv 9 with queued Lv 4 & Lv 8 perks!
    const friend = await connectClient(baseUrl);
    await new Promise<{ ok: boolean }>((r) =>
      friend.emit('player:join_room', { roomCode, idToken: 'dev:f3:Cara:guest' }, r),
    );
    const createdFriend = await new Promise<{ ok: boolean }>((r) =>
      friend.emit(
        'lobby:save_character',
        { roomCode, name: 'Cara', raceId: 'dwarf', classId: 'ranger' },
        r,
      ),
    );
    expect(createdFriend.ok).toBe(true);
    const caraId = liveRoom.players.get('f3')!.characterId!;
    expect(liveRoom.characters[caraId]!.level).toBe(9);
    expect(liveRoom.pendingPerkLevels[caraId]).toEqual([4, 8]);

    // Blocked from readying until perks are picked
    expect((await new Promise<{ ok: boolean }>((r) => friend.emit('town:set_ready', { roomCode, ready: true }, r))).ok).toBe(false);

    const lv4Perk = CLASS_DEFS.ranger.perks.find((p) => p.levelRequired === 4)!;
    const lv8Perk = CLASS_DEFS.ranger.perks.find((p) => p.levelRequired === 8)!;
    expect((await new Promise<{ ok: boolean }>((r) => friend.emit('lobby:select_perk', { roomCode, perkId: lv4Perk.id }, r))).ok).toBe(true);
    expect((await new Promise<{ ok: boolean }>((r) => friend.emit('lobby:select_perk', { roomCode, perkId: lv8Perk.id }, r))).ok).toBe(true);
    expect(liveRoom.pendingPerkLevels[caraId]).toBeUndefined();

    // 5. All players ready -> Embark on Tier 2 Quest Board dungeon (2h -> 8-10 rooms, biome propagated!)
    const selectedQuest = townSnap.town!.quests[0]!;
    const questId = selectedQuest.id;
    expect(
      (
        await new Promise<{ ok: boolean }>((r) =>
          host.emit(
            'town:select_quest',
            { roomCode, questId, durationMinutes: 120, difficulty: 'hard' },
            r,
          ),
        )
      ).ok,
    ).toBe(true);
    for (const s of [host, p2, friend]) {
      expect((await new Promise<{ ok: boolean }>((r) => s.emit('town:set_ready', { roomCode, ready: true }, r))).ok).toBe(true);
    }

    const tier2Explore = waitForHydrate(tv, (s) => s.status === 'exploring' && s.dungeonGraph !== null, 4000);
    expect((await new Promise<{ ok: boolean }>((r) => host.emit('town:embark', { roomCode }, r))).ok).toBe(true);
    const d2Snap = await tier2Explore;
    expect(d2Snap.dungeonGraph!.roomOrder.length).toBeGreaterThanOrEqual(11);
    expect(d2Snap.dungeonGraph!.roomOrder.length).toBeLessThanOrEqual(14);
    expect(d2Snap.dungeonGraph!.biome).toBe(selectedQuest.biomeId);

    // 5b. Joined player couch reaction broadcasts tv:reaction and enforces 1.5s cooldown
    const reactionPromise = new Promise<{ speakerName: string; emoji: string }>((resolve) => {
      tv.once('tv:reaction', resolve);
    });
    const reactOk = await new Promise<{ ok: boolean }>((r) =>
      p2.emit('player:react', { roomCode, reactionId: 'fire' }, r),
    );
    expect(reactOk.ok).toBe(true);
    const receivedReaction = await reactionPromise;
    expect(receivedReaction.speakerName).toBe('Bob');
    expect(receivedReaction.emoji).toBe('🔥');

    const reactSpam = await new Promise<{ ok: boolean; error?: string }>((r) =>
      p2.emit('player:react', { roomCode, reactionId: 'sword' }, r),
    );
    expect(reactSpam.ok).toBe(false);
    expect(reactSpam.error).toMatch(/wait/i);

    // 6. Pause & Save mid-dungeon -> Resume with AI-voiced "Previously on Rune Masters..." recap!
    const pauseRes = await new Promise<{ ok: boolean }>((r) =>
      host.emit('host:pause_save', { roomCode }, r),
    );
    expect(pauseRes.ok).toBe(true);
    expect(liveRoom.status).toBe('paused');

    const ttsCountBefore = ttsEvents.length;
    const resumeRes = await new Promise<{ ok: boolean; recapText?: string | null }>((r) =>
      host.emit('host:resume_session', { roomCode }, r),
    );
    expect(resumeRes.ok).toBe(true);
    expect(resumeRes.recapText).toContain('Previously on Rune Masters');
    expect(liveRoom.status).toBe('exploring');
    expect(ttsEvents.length).toBeGreaterThan(ttsCountBefore);

    // 7. New TV room sees paused/saved party via host:list_saved
    const tv2 = await connectClient(baseUrl);
    const c2 = await new Promise<{ ok: boolean; roomCode?: string }>((r) => tv2.emit('tv:create_room', r));
    const host2 = await connectClient(baseUrl);
    await new Promise<{ ok: boolean }>((r) =>
      host2.emit('player:join_room', { roomCode: c2.roomCode!, idToken: 'dev:h1:Alice:google' }, r),
    );
    const listed = await new Promise<{
      ok: boolean;
      parties?: Array<{ partyId: string; name: string }>;
    }>((r) => host2.emit('host:list_saved', { roomCode: c2.roomCode! }, r));
    expect(listed.ok).toBe(true);
    expect(listed.parties?.some((p) => p.name === 'Sunblade Co.')).toBe(true);

    tv.disconnect();
    tv2.disconnect();
    host.disconnect();
    host2.disconnect();
    p2.disconnect();
    friend.disconnect();
  }, 15000);

  it('supports late-joining during exploration & combat, kicking dropped active-turn player, and auto-transferring Host on disconnect', async () => {
    const tv = await connectClient(baseUrl);
    const h = await connectClient(baseUrl);
    const p2 = await connectClient(baseUrl);
    const p3 = await connectClient(baseUrl);

    const created = await new Promise<{ ok: boolean; roomCode?: string }>((r) =>
      tv.emit('tv:create_room', r),
    );
    const roomCode = created.roomCode!;

    const jh = await new Promise<{ ok: boolean; isHost?: boolean }>((r) =>
      h.emit('player:join_room', { roomCode, idToken: 'dev:ha:HostA:google' }, r),
    );
    const j2 = await new Promise<{ ok: boolean; isHost?: boolean }>((r) =>
      p2.emit('player:join_room', { roomCode, idToken: 'dev:pb:PlayerB:guest' }, r),
    );
    const j3 = await new Promise<{ ok: boolean; isHost?: boolean }>((r) =>
      p3.emit('player:join_room', { roomCode, idToken: 'dev:pc:PlayerC:guest' }, r),
    );
    expect(jh.isHost).toBe(true);
    expect(j2.isHost).toBe(false);
    expect(j3.isHost).toBe(false);

    await new Promise<{ ok: boolean }>((r) =>
      h.emit('host:configure', { roomCode, difficulty: 'normal', durationMinutes: 30, partyName: 'Test Party' }, r),
    );
    for (const [sock, name, raceId, classId] of [
      [h, 'HostA', 'human', 'fighter'],
      [p2, 'PlayerB', 'elf', 'ranger'],
      [p3, 'PlayerC', 'dwarf', 'paladin'],
    ] as const) {
      await new Promise<{ ok: boolean }>((r) =>
        sock.emit('lobby:save_character', { roomCode, name, raceId, classId }, r),
      );
      await new Promise<{ ok: boolean }>((r) =>
        sock.emit('lobby:set_ready', { roomCode, ready: true }, r),
      );
    }

    // Enter Town -> Ready -> Embark into Exploring
    const townWait = waitForHydrate(tv, (s) => s.status === 'town', 4000);
    expect((await new Promise<{ ok: boolean }>((r) => h.emit('host:start_game', { roomCode }, r))).ok).toBe(true);
    await townWait;
    for (const s of [h, p2, p3]) {
      await new Promise<{ ok: boolean }>((r) => s.emit('town:set_ready', { roomCode, ready: true }, r));
    }
    const exploreWait = waitForHydrate(tv, (s) => s.status === 'exploring', 4000);
    expect((await new Promise<{ ok: boolean }>((r) => h.emit('town:embark', { roomCode }, r))).ok).toBe(true);
    await exploreWait;

    const liveRoom = app.roomManager.rooms.get(roomCode)!;

    // Late join during exploring
    const lateExp = await connectClient(baseUrl);
    const jLate1 = await new Promise<{ ok: boolean }>((r) =>
      lateExp.emit('player:join_room', { roomCode, idToken: 'dev:ld1:Scout:guest' }, r),
    );
    expect(jLate1.ok).toBe(true);
    const saveLate1 = await new Promise<{ ok: boolean }>((r) =>
      lateExp.emit('lobby:save_character', { roomCode, name: 'Scout', raceId: 'halfling', classId: 'rogue' }, r),
    );
    expect(saveLate1.ok).toBe(true);
    const late1CharId = liveRoom.players.get('ld1')!.characterId!;
    expect(liveRoom.heroPositions[late1CharId]).toBeDefined();

    // Start combat & late join during combat
    const combatWait = waitForHydrate(tv, (s) => s.status === 'combat' && s.combat !== null, 4000);
    expect((await new Promise<{ ok: boolean }>((r) => h.emit('explore:start_combat', { roomCode }, r))).ok).toBe(true);
    await combatWait;

    const lateComb = await connectClient(baseUrl);
    const jLate2 = await new Promise<{ ok: boolean }>((r) =>
      lateComb.emit('player:join_room', { roomCode, idToken: 'dev:ld2:Arcanist:guest' }, r),
    );
    expect(jLate2.ok).toBe(true);
    const saveLate2 = await new Promise<{ ok: boolean }>((r) =>
      lateComb.emit('lobby:save_character', { roomCode, name: 'Arcanist', raceId: 'human', classId: 'wizard' }, r),
    );
    expect(saveLate2.ok).toBe(true);
    const late2CharId = liveRoom.players.get('ld2')!.characterId!;
    expect(liveRoom.combat!.units[`hero:${late2CharId}`]).toBeDefined();
    expect(liveRoom.combat!.initiativeOrder).toContain(`hero:${late2CharId}`);

    // Host kicks dropped PlayerC while it is PlayerC's active turn in combat
    const p3CharId = liveRoom.players.get('pc')!.characterId!;
    const p3UnitId = `hero:${p3CharId}`;
    liveRoom.combat!.initiativeOrder = [
      p3UnitId,
      ...liveRoom.combat!.initiativeOrder.filter((id) => id !== p3UnitId),
    ];
    liveRoom.combat!.activeTurnIndex = 0;
    liveRoom.combat!.activeUnitId = p3UnitId;
    liveRoom.combat!.phase = 'player_turn';

    const p3Dropped = waitForHydrate(tv, (s) => s.players.some((pl) => pl.uid === 'pc' && !pl.connected), 4000);
    p3.disconnect();
    await p3Dropped;

    // Non-host cannot kick
    const badKick = await new Promise<{ ok: boolean }>((r) =>
      p2.emit('host:kick_player', { roomCode, targetUid: 'pc' }, r),
    );
    expect(badKick.ok).toBe(false);

    // Host kicks dropped PlayerC cleanly -> combat advances past removed unit without hanging!
    const kickRes = await new Promise<{ ok: boolean }>((r) =>
      h.emit('host:kick_player', { roomCode, targetUid: 'pc' }, r),
    );
    expect(kickRes.ok).toBe(true);
    expect(liveRoom.players.has('pc')).toBe(false);
    expect(liveRoom.characters[p3CharId]).toBeUndefined();
    expect(liveRoom.combat!.units[p3UnitId]).toBeUndefined();
    expect(liveRoom.combat!.activeUnitId).not.toBe(p3UnitId);
    expect(liveRoom.combat!.activeUnitId).toBeTruthy();

    // Host disconnects -> Host automatically transfers to next connected player in join order (p2)!
    const hostTransferred = waitForHydrate(tv, (s) => s.hostUid === 'pb', 4000);
    h.disconnect();
    const afterTransfer = await hostTransferred;
    expect(afterTransfer.hostUid).toBe('pb');
    expect(afterTransfer.players.find((pl) => pl.uid === 'pb')?.isHost).toBe(true);
    expect(afterTransfer.players.find((pl) => pl.uid === 'ha')?.isHost).toBe(false);

    // New host (p2) can now kick someone else (ld1)
    const kickByNewHost = await new Promise<{ ok: boolean }>((r) =>
      p2.emit('host:kick_player', { roomCode, targetUid: 'ld1' }, r),
    );
    expect(kickByNewHost.ok).toBe(true);
    expect(liveRoom.players.has('ld1')).toBe(false);

    tv.disconnect();
    p2.disconnect();
    lateExp.disconnect();
    lateComb.disconnect();
  }, 15000);
});
