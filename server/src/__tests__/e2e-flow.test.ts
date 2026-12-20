import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  RoomSnapshot,
  ServerToClientEvents,
  TtsPayload,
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

describe('End-to-End Multi-Client Socket.IO Flow', () => {
  let app: Awaited<ReturnType<typeof createApp>>;
  let baseUrl: string;

  beforeAll(async () => {
    app = await createApp({
      store: new InMemoryStore(),
      auth: new DevAuthVerifier(),
      ai: new MockAiDmProvider(),
      originDelayMs: 50,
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

  it(
    'runs pairing -> host setup -> duplicate classes lobby -> Origin Story TTS -> 3s +1 React & door pause -> phased combat ghosts & lockout -> reconnect hydrate',
    async () => {
      const tv = await connectClient(baseUrl);
      const p1 = await connectClient(baseUrl);
      const p2 = await connectClient(baseUrl);
      const p3 = await connectClient(baseUrl);

      const ttsEvents: TtsPayload[] = [];
      tv.on('tv:tts', (payload) => ttsEvents.push(payload));

      // 1. TV creates room and unlocks audio
      const created = await new Promise<{ ok: boolean; roomCode?: string }>((resolve) => {
        tv.emit('tv:create_room', resolve);
      });
      expect(created.ok).toBe(true);
      const roomCode = created.roomCode!;
      expect(roomCode).toHaveLength(6);
      tv.emit('tv:audio_unlocked', { unlocked: true });

      // 2. Host (p1) claims TV first; p2 & p3 join as non-hosts
      const j1 = await new Promise<{ ok: boolean; isHost?: boolean }>((resolve) => {
        p1.emit('player:join_room', { roomCode, idToken: 'dev:u1:Alice:google' }, resolve);
      });
      expect(j1.ok).toBe(true);
      expect(j1.isHost).toBe(true);

      const j2 = await new Promise<{ ok: boolean; isHost?: boolean }>((resolve) => {
        p2.emit('player:join_room', { roomCode, idToken: 'dev:u2:Bob:guest' }, resolve);
      });
      expect(j2.ok).toBe(true);
      expect(j2.isHost).toBe(false);

      const j3 = await new Promise<{ ok: boolean; isHost?: boolean }>((resolve) => {
        p3.emit('player:join_room', { roomCode, idToken: 'dev:u3:Cara:password' }, resolve);
      });
      expect(j3.ok).toBe(true);
      expect(j3.isHost).toBe(false);

      // 3. Non-host cannot configure session; Host configures 30m Normal
      const badCfg = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        p2.emit(
          'host:configure',
          { roomCode, difficulty: 'nightmare', durationMinutes: 60 },
          resolve,
        );
      });
      expect(badCfg.ok).toBe(false);

      const goodCfg = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit(
          'host:configure',
          { roomCode, difficulty: 'normal', durationMinutes: 30, partyName: 'E2E Delvers' },
          resolve,
        );
      });
      expect(goodCfg.ok).toBe(true);

      // 4. Generate AI portrait for p1 & create heroes (duplicate Wizard class allowed!)
      const portraitRes = await new Promise<{ ok: boolean; portraitDataUrl?: string }>((resolve) => {
        p1.emit(
          'lobby:generate_portrait',
          {
            roomCode,
            name: 'Alice',
            raceId: 'human',
            classId: 'wizard',
            appearance: 'crimson cloak and rune staff',
          },
          resolve,
        );
      });
      expect(portraitRes.ok).toBe(true);
      expect(portraitRes.portraitDataUrl).toContain('data:image/');

      for (const [sock, name, raceId, classId, portraitDataUrl] of [
        [p1, 'Alice', 'human', 'wizard', portraitRes.portraitDataUrl],
        [p2, 'Bob', 'elf', 'wizard', undefined],
        [p3, 'Cara', 'dwarf', 'fighter', undefined],
      ] as const) {
        const saved = await new Promise<{ ok: boolean }>((resolve) => {
          sock.emit(
            'lobby:save_character',
            { roomCode, name, raceId, classId, portraitDataUrl },
            resolve,
          );
        });
        expect(saved.ok).toBe(true);
        const ready = await new Promise<{ ok: boolean }>((resolve) => {
          sock.emit('lobby:set_ready', { roomCode, ready: true }, resolve);
        });
        expect(ready.ok).toBe(true);
      }

      // 5. Start game -> enters Town Hub first with random starting gold [25, 55] -> Embark broadcasts 'loading' -> Origin Story TTS -> exploring
      const townPromise = waitForHydrate(tv, (s) => s.status === 'town' && s.town !== null, 4000);
      const started = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('host:start_game', { roomCode }, resolve);
      });
      expect(started.ok).toBe(true);
      const townSnap = await townPromise;
      for (const c of Object.values(townSnap.characters)) {
        expect(c.gold).toBeGreaterThanOrEqual(25);
        expect(c.gold).toBeLessThanOrEqual(55);
      }

      for (const sock of [p1, p2, p3]) {
        const tReady = await new Promise<{ ok: boolean }>((resolve) => {
          sock.emit('town:set_ready', { roomCode, ready: true }, resolve);
        });
        expect(tReady.ok).toBe(true);
      }

      const seenStatuses: string[] = [];
      const trackStatus = (snap: RoomSnapshot) => seenStatuses.push(snap.status);
      tv.on('room:hydrate', trackStatus);
      const exploringPromise = waitForHydrate(tv, (s) => s.status === 'exploring', 4000);
      const embarked = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('town:embark', { roomCode }, resolve);
      });
      expect(embarked.ok).toBe(true);
      const exploreSnap = await exploringPromise;
      tv.off('room:hydrate', trackStatus);
      expect(seenStatuses).toContain('loading');
      expect(seenStatuses.indexOf('loading')).toBeLessThan(seenStatuses.indexOf('origin'));
      expect(exploreSnap.originStory).toBeTruthy();
      expect(exploreSnap.dungeonGraph?.storyline).toBeTruthy();
      expect(exploreSnap.dungeonGraph?.questObjective).toBeTruthy();
      expect(exploreSnap.dungeonGraph?.dungeonLore).toBeTruthy();
      expect(ttsEvents.length).toBeGreaterThanOrEqual(1);

      // 6. Exploration action + 3s +1 React + 3rd player rejection
      const runeFlashPromise = new Promise<{ abilityId?: string; runeName?: string }>((resolve) => {
        tv.once('combat:action_event', (ev) => resolve(ev));
      });
      const exploreHeal = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:cast_rune', { roomCode, abilityId: 'first_aid' }, resolve);
      });
      expect(exploreHeal.ok).toBe(true);
      const runeFlashEv = await runeFlashPromise;
      expect(runeFlashEv.abilityId).toBe('first_aid');
      expect(runeFlashEv.runeName).toBe('First Aid Rune');

      const leadRes = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:submit_action', { roomCode, source: 'text', text: 'I kick the altar!' }, resolve);
      });
      expect(leadRes.ok).toBe(true);

      const react2 = await new Promise<{ ok: boolean }>((resolve) => {
        p2.emit('explore:react', { roomCode }, resolve);
      });
      expect(react2.ok).toBe(true);

      const react3 = await new Promise<{ ok: boolean }>((resolve) => {
        p3.emit('explore:react', { roomCode }, resolve);
      });
      expect(react3.ok).toBe(false);

      const afterCounter = waitForHydrate(tv, (s) => s.explorationVoice.phase === 'idle', 4000);
      const sentCounter = await new Promise<{ ok: boolean }>((resolve) => {
        p2.emit('explore:submit_react_text', { roomCode, text: 'I tackle her first!' }, resolve);
      });
      expect(sentCounter.ok).toBe(true);
      await afterCounter;

      // 7. Monster gatekeeping blocks unvisited forward door -> clear room -> Door pause via +1 React
      const liveRoomForDoor = app.roomManager.rooms.get(roomCode)!;
      const startRoomRef = liveRoomForDoor.dungeonGraph!.rooms[exploreSnap.currentRoomId!]!;
      const doorTarget = startRoomRef.doors[0]!.targetRoomId;
      const blockedDoor = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:enter_door', { roomCode, targetRoomId: doorTarget }, resolve);
      });
      expect(blockedDoor.ok).toBe(false);

      startRoomRef.cleared = true;
      const openDoor = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:enter_door', { roomCode, targetRoomId: doorTarget }, resolve);
      });
      expect(openDoor.ok).toBe(true);
      const pauseDoor = await new Promise<{ ok: boolean }>((resolve) => {
        p2.emit('explore:react', { roomCode }, resolve);
      });
      expect(pauseDoor.ok).toBe(true);
      expect(app.roomManager.rooms.get(roomCode)?.currentRoomId).toBe(exploreSnap.currentRoomId);
      startRoomRef.cleared = false;

      // 7b. Post-room recovery Rune casting (First Aid Rune during exploration!)
      const heroChar = Object.values(exploreSnap.characters)[0]!;
      heroChar.currentHp = 5;
      app.roomManager.rooms.get(roomCode)!.characters[heroChar.id]!.currentHp = 5;
      const castRes = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit(
          'explore:cast_rune',
          { roomCode, abilityId: 'first_aid', targetCharacterId: heroChar.id },
          resolve,
        );
      });
      expect(castRes.ok).toBe(true);
      expect(app.roomManager.rooms.get(roomCode)!.characters[heroChar.id]!.currentHp).toBeGreaterThan(5);

      // 7c. Unequip & re-equip weapon and armor cleanly (returns to bag & merges stacks)
      const p1CharId = app.roomManager.rooms.get(roomCode)!.players.get('u1')!.characterId!;
      const p1Char = app.roomManager.rooms.get(roomCode)!.characters[p1CharId]!;
      const origWeapon = p1Char.equipment.weapon!;
      const origArmor = p1Char.equipment.armor!;
      const origMaxMp = p1Char.maxMp;

      const unequipWpn = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:unequip_item', { roomCode, slot: 'weapon' }, resolve);
      });
      expect(unequipWpn.ok).toBe(true);
      expect(p1Char.equipment.weapon).toBeNull();
      expect(p1Char.inventory.find((s) => s.itemId === `equip:${origWeapon}`)?.quantity).toBe(1);

      const unequipArm = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:unequip_item', { roomCode, slot: 'armor' }, resolve);
      });
      expect(unequipArm.ok).toBe(true);
      expect(p1Char.equipment.armor).toBeNull();
      expect(p1Char.maxMp).toBeLessThanOrEqual(origMaxMp);

      const reequipWpn = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:equip_item', { roomCode, equipmentId: origWeapon }, resolve);
      });
      expect(reequipWpn.ok).toBe(true);
      expect(p1Char.equipment.weapon).toBe(origWeapon);

      const reequipArm = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:equip_item', { roomCode, equipmentId: origArmor }, resolve);
      });
      expect(reequipArm.ok).toBe(true);
      expect(p1Char.equipment.armor).toBe(origArmor);
      expect(p1Char.maxMp).toBe(origMaxMp);

      // 8. Guaranteed direct Start Fight button (explore:start_combat) -> test turn-based initiative gating!
      const combatPromise = waitForHydrate(tv, (s) => s.status === 'combat' && s.combat !== null, 4000);
      const fightStart = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('explore:start_combat', { roomCode }, resolve);
      });
      expect(fightStart.ok).toBe(true);
      const combatSnap = await combatPromise;
      expect(combatSnap.combat?.initiativeOrder.length).toBeGreaterThanOrEqual(3);

      // Force p1 active turn for deterministic E2E assertion
      const liveCombat = app.roomManager.rooms.get(roomCode)!.combat!;
      liveCombat.initiativeOrder = [
        `hero:${Object.keys(combatSnap.characters)[0]}`,
        ...liveCombat.initiativeOrder.filter(
          (id) => id !== `hero:${Object.keys(combatSnap.characters)[0]}`,
        ),
      ];
      liveCombat.activeTurnIndex = 0;
      liveCombat.activeUnitId = liveCombat.initiativeOrder[0]!;
      liveCombat.phase = 'player_turn';
      const activeHeroId = liveCombat.activeUnitId;
      const activeHero = liveCombat.units[activeHeroId]!;

      // Out-of-turn p2 is rejected
      const badMove = await new Promise<{ ok: boolean }>((resolve) => {
        p2.emit('combat:move', { roomCode, to: { x: 4, y: 5 } }, resolve);
      });
      expect(badMove.ok).toBe(false);

      // Active hero moves once to an empty reachable tile -> then explicitly Defends -> advances turn
      const moveOk = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('combat:move', { roomCode, to: { x: activeHero.x, y: activeHero.y - 1 } }, resolve);
      });
      expect(moveOk.ok).toBe(true);

      const actOk = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('combat:act', { roomCode, actionKind: 'defend' }, resolve);
      });
      expect(actOk.ok).toBe(true);
      expect(app.roomManager.rooms.get(roomCode)!.combat?.activeUnitId).not.toBe(activeHeroId);

      // 9. Disconnect & reconnect TV + Player -> room:hydrate restores exact state!
      tv.disconnect();
      p2.disconnect();
      const tvRe = await connectClient(baseUrl);
      const p2Re = await connectClient(baseUrl);

      const tvHydrated = await new Promise<{ ok: boolean; snapshot?: RoomSnapshot }>((resolve) => {
        tvRe.emit('tv:reconnect', { roomCode }, resolve);
      });
      expect(tvHydrated.ok).toBe(true);
      expect(tvHydrated.snapshot?.combat).not.toBeNull();

      const p2Hydrated = await new Promise<{ ok: boolean; snapshot?: RoomSnapshot }>((resolve) => {
        p2Re.emit('player:join_room', { roomCode, idToken: 'dev:u2:Bob:guest' }, resolve);
      });
      expect(p2Hydrated.ok).toBe(true);
      expect(p2Hydrated.snapshot?.combat).not.toBeNull();

      // 10. Post-dungeon / Wipe Host options: Retry, New Crawl (keeps party level), and End
      const liveRoom = app.roomManager.rooms.get(roomCode)!;
      const firstHeroId = Object.keys(liveRoom.characters)[0]!;
      liveRoom.characters[firstHeroId]!.level = 3;
      liveRoom.characters[firstHeroId]!.gold = 99;
      liveRoom.status = 'wipe';

      const retryRes = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('host:session_action', { roomCode, action: 'retry' }, resolve);
      });
      expect(retryRes.ok).toBe(true);
      expect(liveRoom.status).toBe('exploring');

      liveRoom.status = 'victory';
      const newCrawlRes = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('host:session_action', { roomCode, action: 'new_crawl' }, resolve);
      });
      expect(newCrawlRes.ok).toBe(true);
      expect(liveRoom.status).toBe('pairing');
      expect(liveRoom.characters[firstHeroId]!.level).toBe(3); // Kept level!
      expect(liveRoom.characters[firstHeroId]!.gold).toBe(99); // Kept gold!

      liveRoom.status = 'victory';
      const endRes = await new Promise<{ ok: boolean }>((resolve) => {
        p1.emit('host:session_action', { roomCode, action: 'end' }, resolve);
      });
      expect(endRes.ok).toBe(true);
      expect(liveRoom.status).toBe('ended');

      tvRe.disconnect();
      p1.disconnect();
      p2Re.disconnect();
      p3.disconnect();
    },
    15000,
  );
});
