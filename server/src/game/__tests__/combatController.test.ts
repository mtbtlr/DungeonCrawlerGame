import { describe, expect, it, vi } from 'vitest';
import {
  createSeededRng,
  createStarterCharacter,
  generateDungeonGraph,
  type LogEntry,
} from '@dungeon/shared';
import { CombatController } from '../combatController.js';
import { createIdleVoiceState, type ActiveRoom, type RoomEmitter } from '../types.js';

function makeCombatFixture(opts?: { monsterIds?: string[]; hpOverrides?: Record<string, number> }) {
  const logs: LogEntry[] = [];
  const actionEvents: unknown[] = [];
  const emitter: RoomEmitter = {
    broadcastHydrate: vi.fn(),
    appendLog: (_r, entry) => {
      const full: LogEntry = { id: `${logs.length + 1}`, timestamp: '', ...entry };
      logs.push(full);
      return full;
    },
    emitVoiceState: vi.fn(),
    emitSkillCheck: vi.fn(),
    emitTts: vi.fn(),
    emitCombatState: vi.fn(),
    emitActionEvent: (_r, ev) => actionEvents.push(ev),
    emitVictory: vi.fn(),
    emitReaction: vi.fn(),
    toastToUid: vi.fn(),
    persist: vi.fn().mockResolvedValue(undefined),
  };

  const graph = generateDungeonGraph(30, 'normal', createSeededRng(20), 2);
  const startRoom = graph.rooms[graph.startRoomId]!;
  startRoom.monsterIds = opts?.monsterIds ?? ['goblin_scout', 'goblin_scout'];

  const c1 = createStarterCharacter({
    id: 'c1',
    ownerUid: 'u1',
    name: 'Aria',
    raceId: 'human',
    classId: 'ranger',
  });
  const c2 = createStarterCharacter({
    id: 'c2',
    ownerUid: 'u2',
    name: 'Bram',
    raceId: 'dwarf',
    classId: 'fighter',
  });
  if (opts?.hpOverrides?.c1) c1.currentHp = opts.hpOverrides.c1;

  const room: ActiveRoom = {
    sessionId: 's1',
    roomCode: 'TEST99',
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
    originStory: null,
    recapText: null,
    players: new Map([
      ['u1', { uid: 'u1', displayName: 'U1', characterId: 'c1', characterName: 'Aria', raceId: 'human', classId: 'ranger', ready: true, isHost: true, connected: true }],
      ['u2', { uid: 'u2', displayName: 'U2', characterId: 'c2', characterName: 'Bram', raceId: 'dwarf', classId: 'fighter', ready: true, isHost: false, connected: true }],
    ]),
    socketToUid: new Map(),
    lastReactionMs: new Map(),
    nextJoinOrder: 3,
    characters: { c1, c2 },
    dungeonGraph: graph,
    currentRoomId: startRoom.id,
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

  return { room, logs, actionEvents, emitter };
}

function makeFixedInitiativeHeroFirst(f: ReturnType<typeof makeCombatFixture>, heroId = 'hero:c1') {
  const combat = f.room.combat!;
  combat.initiativeOrder = [
    heroId,
    ...combat.initiativeOrder.filter((id) => id !== heroId),
  ];
  combat.activeTurnIndex = 0;
  combat.activeUnitId = heroId;
  combat.phase = 'player_turn';
  combat.hasMovedThisTurn = false;
  combat.bloodTapUsedThisTurn = false;
}

describe('CombatController — Turn-Based Initiative', () => {
  it('enforces initiative turn order and rejects out-of-turn players', async () => {
    const f = makeCombatFixture();
    const ctrl = new CombatController({ emitter: f.emitter, rng: createSeededRng(1), actionDelayMs: 0 });
    await ctrl.startCombat(f.room, { isAmbush: false });
    makeFixedInitiativeHeroFirst(f, 'hero:c1');

    // u2 tries to act during u1's turn -> rejected!
    const badMove = ctrl.moveActiveHero(f.room, 'u2', { x: 4, y: 5 });
    expect(badMove.ok).toBe(false);
    const badAct = await ctrl.actActiveHero(f.room, 'u2', { actionKind: 'defend' });
    expect(badAct.ok).toBe(false);

    // u1 moves once -> ok; second move same turn -> rejected!
    const h1 = f.room.combat!.units['hero:c1']!;
    const okMove = ctrl.moveActiveHero(f.room, 'u1', { x: h1.x + 1, y: h1.y });
    expect(okMove.ok).toBe(true);
    const dblMove = ctrl.moveActiveHero(f.room, 'u1', { x: h1.x + 2, y: h1.y });
    expect(dblMove.ok).toBe(false);

    // u1 defends -> grants AC + MP regen and emits SFX action event
    h1.mp = 0;
    const defRes = await ctrl.actActiveHero(f.room, 'u1', { actionKind: 'defend' });
    expect(defRes.ok).toBe(true);
    expect(h1.mp).toBeGreaterThan(0);
    expect(f.actionEvents.length).toBeGreaterThan(0);
  });

  it('lets Wizard cast Blood Tap Rune as a free swift action without ending turn', async () => {
    const f = makeCombatFixture({ monsterIds: ['goblin_scout'] });
    const wiz = createStarterCharacter({
      id: 'c1',
      ownerUid: 'u1',
      name: 'Lyra',
      raceId: 'human',
      classId: 'wizard',
    });
    wiz.currentMp = 1;
    f.room.characters['c1'] = wiz;
    const ctrl = new CombatController({ emitter: f.emitter, rng: createSeededRng(2), actionDelayMs: 0 });
    await ctrl.startCombat(f.room, { isAmbush: false });
    makeFixedInitiativeHeroFirst(f, 'hero:c1');

    const tapRes = await ctrl.actActiveHero(f.room, 'u1', {
      actionKind: 'ability',
      abilityId: 'blood_tap',
    });
    expect(tapRes.ok).toBe(true);
    expect(f.room.combat!.activeUnitId).toBe('hero:c1'); // STILL Wizard's turn!
    expect(f.room.combat!.units['hero:c1']!.mp).toBe(5);
  });

  it('revives Downed ally with First Aid Rune, chases with enemies, and detects wipe', async () => {
    const f = makeCombatFixture({ monsterIds: ['goblin_scout'] });
    const ctrl = new CombatController({ emitter: f.emitter, rng: createSeededRng(7), actionDelayMs: 0 });
    await ctrl.startCombat(f.room, { isAmbush: false });
    makeFixedInitiativeHeroFirst(f, 'hero:c2');

    const h1 = f.room.combat!.units['hero:c1']!;
    const h2 = f.room.combat!.units['hero:c2']!;
    h1.hp = 0;
    h1.isDowned = true;
    h2.x = h1.x;
    h2.y = h1.y + 1;

    const revive = await ctrl.actActiveHero(f.room, 'u2', {
      actionKind: 'ability',
      abilityId: 'first_aid',
      targetUnitId: h1.id,
    });
    expect(revive.ok).toBe(true);
    expect(h1.isDowned).toBe(false);
    expect(h1.hp).toBeGreaterThan(0);

    // Wipe test: enemy actively chases & attacks last living hero
    const enemy = Object.values(f.room.combat!.units).find((u) => u.kind === 'enemy')!;
    h1.hp = 1;
    h1.isDowned = false;
    h2.hp = 0;
    h2.isDowned = true;
    enemy.attackBonus = 50;
    enemy.damageDice = { count: 2, sides: 10, flat: 20 };
    enemy.moveRange = 20;
    enemy.x = h1.x + 3;
    enemy.y = h1.y;
    f.room.combat!.initiativeOrder = [h1.id, enemy.id];
    f.room.combat!.activeTurnIndex = 0;
    f.room.combat!.activeUnitId = h1.id;
    f.room.combat!.phase = 'player_turn';

    await ctrl.endHeroTurn(f.room, 'u1');
    expect(f.room.combat!.phase).toBe('wipe');
    expect(f.room.status).toBe('wipe');
  });

  it('awards Victory rewards and persists Lv 4 Perk choice', async () => {
    const f = makeCombatFixture({ monsterIds: ['goblin_scout'] });
    const highRoll = {
      next: () => 0.1,
      int: () => 20,
      rollDice: (count: number, sides: number, flat = 0) => ({
        rolls: Array.from({ length: count }, () => sides),
        total: count * sides + flat,
      }),
    };
    const ctrl = new CombatController({ emitter: f.emitter, rng: highRoll, actionDelayMs: 0 });
    await ctrl.startCombat(f.room, { isAmbush: false });
    makeFixedInitiativeHeroFirst(f, 'hero:c1');

    const enemy = Object.values(f.room.combat!.units).find((u) => u.kind === 'enemy')!;
    enemy.hp = 12;
    f.room.combat!.units['hero:c1']!.attackRange = 25;
    await ctrl.actActiveHero(f.room, 'u1', { actionKind: 'attack', targetUnitId: enemy.id });

    expect(f.room.combat!.phase).toBe('victory');
    expect(f.room.combat!.victorySummary?.xpAwardedEach).toBeGreaterThan(0);
    expect(f.emitter.emitVictory).toHaveBeenCalledTimes(1);
    const attackEvent = (f.actionEvents as Array<{ kind: string; vfxKind?: string; targetDefeated?: boolean }>).find(
      (e) => e.kind === 'attack',
    );
    expect(attackEvent?.vfxKind).toBe('arrow');
    expect(attackEvent?.targetDefeated).toBe(true);

    // Lv 4 Perk test
    const char = f.room.characters['c2']!;
    char.level = 4;
    const hpBefore = char.maxHp;
    const perkRes = await ctrl.selectPerk(f.room, 'u2', 'fighter_bastion');
    expect(perkRes.ok).toBe(true);
    expect(char.perks).toContain('fighter_bastion');
    expect(char.maxHp).toBeGreaterThan(hpBefore);
  });

  it('decrements consumable quantity on use, removes empty stack, and hydrates clients', async () => {
    const f = makeCombatFixture({ monsterIds: ['goblin_scout'] });
    const c1 = f.room.characters['c1']!;
    c1.inventory = [{ itemId: 'minor_health_potion', quantity: 1 }];
    c1.currentHp = 10;

    const ctrl = new CombatController({ emitter: f.emitter, rng: createSeededRng(9), actionDelayMs: 0 });
    await ctrl.startCombat(f.room, { isAmbush: false });
    makeFixedInitiativeHeroFirst(f, 'hero:c1');
    const hydrateCallsBefore = vi.mocked(f.emitter.broadcastHydrate).mock.calls.length;

    const used = await ctrl.actActiveHero(f.room, 'u1', {
      actionKind: 'item',
      itemId: 'minor_health_potion',
      targetUnitId: 'hero:c1',
    });
    expect(used.ok).toBe(true);
    expect(c1.inventory).toEqual([]); // Stack removed at 0!
    expect(vi.mocked(f.emitter.broadcastHydrate).mock.calls.length).toBeGreaterThan(hydrateCallsBefore);

    // Trying to use again when empty fails cleanly
    makeFixedInitiativeHeroFirst(f, 'hero:c1');
    const usedAgain = await ctrl.actActiveHero(f.room, 'u1', {
      actionKind: 'item',
      itemId: 'minor_health_potion',
      targetUnitId: 'hero:c1',
    });
    expect(usedAgain.ok).toBe(false);
  });

  it('supports 8-way diagonal melee, Charge Rune dash-and-strike, absorbed-armor logs, and Rune Flash metadata', async () => {
    const f = makeCombatFixture({ monsterIds: ['skeleton_guard'] });
    const ctrl = new CombatController({ emitter: f.emitter, rng: createSeededRng(42), actionDelayMs: 0 });
    await ctrl.startCombat(f.room, { isAmbush: false });
    makeFixedInitiativeHeroFirst(f, 'hero:c2'); // Fighter

    const fighter = f.room.combat!.units['hero:c2']!;
    const skel = Object.values(f.room.combat!.units).find((u) => u.kind === 'enemy')!;
    f.room.combat!.obstacles = [];
    fighter.x = 3;
    fighter.y = 5;
    skel.x = 7;
    skel.y = 5;
    skel.hp = 60;
    skel.ac = 24; // Triggers armor mitigation log!

    // Charge Rune dashes from (3,5) adjacent to (7,5) and strikes with Rune Flash fields
    const chargeRes = await ctrl.actActiveHero(f.room, 'u2', {
      actionKind: 'ability',
      abilityId: 'charge_strike',
      targetUnitId: skel.id,
    });
    expect(chargeRes.ok).toBe(true);
    expect(Math.max(Math.abs(fighter.x - skel.x), Math.abs(fighter.y - skel.y))).toBe(1);
    const chargeEvent = (f.actionEvents as Array<{ abilityId?: string; runeName?: string; kind: string }>).find(
      (e) => e.abilityId === 'charge_strike',
    );
    expect(chargeEvent?.runeName).toBe('Charge Rune');

    // Absorbed damage logged when hitting high AC
    const hasAbsorbedOrFumbleLog = f.logs.some(
      (l) => l.text.includes('absorbed by AC') || l.text.includes('FUMBLE!'),
    );
    expect(hasAbsorbedOrFumbleLog).toBe(true);

    // Blocked dash rejects cleanly without spending MP
    makeFixedInitiativeHeroFirst(f, 'hero:c2');
    fighter.x = 2;
    fighter.y = 5;
    skel.x = 6;
    skel.y = 5;
    f.room.combat!.obstacles = [
      { x: 5, y: 4 }, { x: 6, y: 4 }, { x: 7, y: 4 },
      { x: 5, y: 5 },                 { x: 7, y: 5 },
      { x: 5, y: 6 }, { x: 6, y: 6 }, { x: 7, y: 6 },
    ];
    const mpBefore = fighter.mp;
    const blockedRes = await ctrl.actActiveHero(f.room, 'u2', {
      actionKind: 'ability',
      abilityId: 'charge_strike',
      targetUnitId: skel.id,
    });
    expect(blockedRes.ok).toBe(false);
    expect(fighter.mp).toBe(mpBefore);

    // Diagonal 8-way basic attack succeeds
    f.room.combat!.obstacles = [];
    fighter.x = 5;
    fighter.y = 4;
    const diagRes = await ctrl.actActiveHero(f.room, 'u2', {
      actionKind: 'attack',
      targetUnitId: skel.id,
    });
    expect(diagRes.ok).toBe(true);
  });

  it('applies Close-Quarters -2 penalty when Ranger fires with an adjacent living enemy', async () => {
    const f = makeCombatFixture({ monsterIds: ['goblin_scout'] });
    const fixed = {
      next: () => 0.1,
      int: () => 10,
      rollDice: (count: number, sides: number, flat = 0) => ({
        rolls: Array.from({ length: count }, () => 4),
        total: count * 4 + flat,
      }),
    };
    const ctrl = new CombatController({ emitter: f.emitter, rng: fixed, actionDelayMs: 0 });
    await ctrl.startCombat(f.room, { isAmbush: false });
    makeFixedInitiativeHeroFirst(f, 'hero:c1'); // Ranger

    const ranger = f.room.combat!.units['hero:c1']!;
    const gob = Object.values(f.room.combat!.units).find((u) => u.kind === 'enemy')!;
    ranger.x = 5;
    ranger.y = 5;
    gob.x = 6;
    gob.y = 6; // Diagonally adjacent!

    const res = await ctrl.actActiveHero(f.room, 'u1', {
      actionKind: 'attack',
      targetUnitId: gob.id,
    });
    expect(res.ok).toBe(true);
    expect(f.logs.some((l) => l.text.includes('[Close-Quarters -2]'))).toBe(true);
  });

  it('allows First Aid Rune at hero effective move range and rejects beyond move range', async () => {
    const f = makeCombatFixture({ monsterIds: ['goblin_scout'] });
    const ctrl = new CombatController({ emitter: f.emitter, rng: createSeededRng(55), actionDelayMs: 0 });
    await ctrl.startCombat(f.room, { isAmbush: false });
    makeFixedInitiativeHeroFirst(f, 'hero:c2'); // Fighter, Move 4

    const fighter = f.room.combat!.units['hero:c2']!;
    const ranger = f.room.combat!.units['hero:c1']!;
    fighter.x = 2;
    fighter.y = 4;
    ranger.hp = 5;

    // 5 tiles away -> rejected!
    ranger.x = 7;
    ranger.y = 4;
    const tooFar = await ctrl.actActiveHero(f.room, 'u2', {
      actionKind: 'ability',
      abilityId: 'first_aid',
      targetUnitId: ranger.id,
    });
    expect(tooFar.ok).toBe(false);

    // 4 tiles away (diagonal count = max(4, 2) = 4 == Fighter moveRange) -> succeeds!
    ranger.x = 6;
    ranger.y = 6;
    const inMoveRange = await ctrl.actActiveHero(f.room, 'u2', {
      actionKind: 'ability',
      abilityId: 'first_aid',
      targetUnitId: ranger.id,
    });
    expect(inMoveRange.ok).toBe(true);
    expect(ranger.hp).toBeGreaterThan(5);
  });

  it('scales Boss AoE cadence for 2 players and triggers Call for Help + Legendary Action for 4 players', async () => {
    // 2-player Boss: single-target on round 1 (no AoE cleave!)
    const f2 = makeCombatFixture({ monsterIds: ['dread_knight'] });
    const bossRoom2 = f2.room.dungeonGraph!.rooms[f2.room.currentRoomId!]!;
    bossRoom2.roomType = 'boss';
    const fixedHit = {
      next: () => 0.1,
      int: () => 12,
      rollDice: (count: number, _sides: number, flat = 0) => ({
        rolls: Array.from({ length: count }, () => 3),
        total: count * 3 + flat,
      }),
    };
    const ctrl2 = new CombatController({ emitter: f2.emitter, rng: fixedHit, actionDelayMs: 0 });
    await ctrl2.startCombat(f2.room, { isAmbush: false });
    const boss2 = Object.values(f2.room.combat!.units).find((u) => u.isBoss)!;
    const h1 = f2.room.combat!.units['hero:c1']!;
    const h2 = f2.room.combat!.units['hero:c2']!;
    boss2.x = 5;
    boss2.y = 5;
    h1.x = 6;
    h1.y = 5;
    h2.x = 4;
    h2.y = 5;
    h1.hp = 30;
    h2.hp = 30;
    f2.room.combat!.round = 1;
    f2.room.combat!.initiativeOrder = [h1.id, boss2.id, h2.id];
    f2.room.combat!.activeTurnIndex = 0;
    f2.room.combat!.activeUnitId = h1.id;
    await ctrl2.endHeroTurn(f2.room, 'u1');
    // Only ONE of the two adjacent heroes should take damage on round 1
    const hurtCountR1 = [h1, h2].filter((h) => h.hp < 30).length;
    expect(hurtCountR1).toBe(1);

    // 4-player Boss: mid-round 2nd Action triggers Call for Help, then Legendary Action next round
    const f4 = makeCombatFixture({ monsterIds: ['dread_knight'] });
    const bossRoom4 = f4.room.dungeonGraph!.rooms[f4.room.currentRoomId!]!;
    bossRoom4.roomType = 'boss';
    for (const n of [3, 4]) {
      const cid = `c${n}`;
      const uid = `u${n}`;
      f4.room.characters[cid] = {
        ...f4.room.characters['c2']!,
        id: cid,
        ownerUid: uid,
        name: `Hero${n}`,
      };
      f4.room.players.set(uid, {
        uid,
        displayName: `Player${n}`,
        isHost: false,
        connected: true,
        socketId: `s${n}`,
        characterId: cid,
        ready: true,
      });
    }
    const ctrl4 = new CombatController({ emitter: f4.emitter, rng: fixedHit, actionDelayMs: 0 });
    await ctrl4.startCombat(f4.room, { isAmbush: false });
    const boss4 = Object.values(f4.room.combat!.units).find((u) => u.isBoss)!;
    boss4.hp = Math.floor(boss4.maxHp * 0.6); // Eligible to Call for Help immediately
    const c1u = f4.room.combat!.units['hero:c1']!;
    const c2u = f4.room.combat!.units['hero:c2']!;
    const c3u = f4.room.combat!.units['hero:c3']!;
    const c4u = f4.room.combat!.units['hero:c4']!;
    f4.room.combat!.initiativeOrder = [c1u.id, c2u.id, c3u.id, c4u.id, boss4.id];
    f4.room.combat!.activeTurnIndex = 0;
    f4.room.combat!.activeUnitId = c1u.id;
    f4.room.combat!.phase = 'player_turn';

    await ctrl4.endHeroTurn(f4.room, 'u1'); // 1 hero acted
    expect(f4.room.combat!.bossReinforcementsCalled).toBe(0);
    await ctrl4.endHeroTurn(f4.room, 'u2'); // 2 heroes acted -> Call for Help!
    expect(f4.room.combat!.bossReinforcementsCalled).toBe(1);
    expect(Object.values(f4.room.combat!.units).filter((u) => u.kind === 'enemy')).toHaveLength(2);
    expect(f4.logs.some((l) => l.text.includes('Call for Help'))).toBe(true);

    // Next round (reinforcement cap reached = 1/1) -> Legendary Action!
    f4.room.combat!.round = 2;
    f4.room.combat!.heroesActedThisRound = 1;
    f4.room.combat!.bossLegendaryUsedThisRound = false;
    f4.room.combat!.activeTurnIndex = 1;
    f4.room.combat!.activeUnitId = c2u.id;
    f4.room.combat!.phase = 'player_turn';
    boss4.x = c3u.x + 1;
    boss4.y = c3u.y;
    await ctrl4.endHeroTurn(f4.room, 'u2');
    expect(f4.room.combat!.bossLegendaryUsedThisRound).toBe(true);
    expect(f4.logs.some((l) => l.text.includes('Legendary Action'))).toBe(true);
  });
});
