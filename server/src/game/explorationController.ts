import { randomUUID } from 'node:crypto';
import {
  addItemToInventory,
  computeEffectiveStats,
  DIFFICULTY_CONFIGS,
  defaultRng,
  ensureStoryState,
  getOppositeDirection,
  getPartyTier,
  manhattanDistance,
  rollClassMatchedEquipment,
  rollConsumableDrop,
  shouldSteerToBoss,
  STANDARD_TIER1_MONSTER_IDS,
  STORY_DILEMMA_TEMPLATES,
  tileKey,
  type AiDmResponse,
  type DoorDirection,
  type DungeonRoom,
  type ExplorationActionInput,
  type Rng,
  type SkillCheckRollResult,
  type TileCoord,
} from '@dungeon/shared';
import { getAveragePartyLevel } from './types.js';
import type { AiDmProvider } from '../ai/aiDmProvider.js';
import { buildCompactStorySummary } from '../ai/dmPrompts.js';
import { createIdleVoiceState, type ActiveRoom, type RoomEmitter } from './types.js';

export const REACT_WINDOW_MS = 3000;
export const DILEMMA_VOTE_TIMEOUT_MS = 15_000;

export interface ExplorationControllerDeps {
  ai: AiDmProvider;
  emitter: RoomEmitter;
  rng?: Rng;
  dilemmaTimeoutMs?: number;
  onStartCombat: (
    room: ActiveRoom,
    options: { isAmbush: boolean; monsterIdsOverride?: string[]; reason?: string },
  ) => Promise<void>;
}

/**
 * Server-authoritative exploration voice and unified 3-second `+1 React` state machine:
 * IDLE -> LEAD_CAPTURING -> REACT_WINDOW -> REACT_CAPTURING -> RESOLVING_AI_DM -> TTS_PLAYBACK -> IDLE
 * Strictly enforces 1 Lead + 1 Reactor (no chains). Covers both action counters and door prep.
 */
export class ExplorationController {
  private readonly rng: Rng;

  constructor(private readonly deps: ExplorationControllerDeps) {
    this.rng = deps.rng ?? defaultRng;
  }

  private clearVoiceTimer(room: ActiveRoom): void {
    if (room.voiceTimer) {
      clearTimeout(room.voiceTimer);
      room.voiceTimer = null;
    }
  }

  private requireChar(room: ActiveRoom, uid: string) {
    const player = room.players.get(uid);
    if (!player?.characterId) return null;
    return room.characters[player.characterId] ?? null;
  }

  /** Initializes hero exploration tiles near the doorway wall they entered through (or default spawns). */
  initRoomHeroPositions(room: ActiveRoom, enteredFromDirection?: DoorDirection): void {
    if (!room.dungeonGraph || !room.currentRoomId) return;
    const currentRoom = room.dungeonGraph.rooms[room.currentRoomId];
    if (!currentRoom) return;

    const chars = Object.values(room.characters);
    const nextPositions: Record<string, TileCoord> = {};

    if (!enteredFromDirection) {
      chars.forEach((char, idx) => {
        const spawn = currentRoom.heroSpawns[idx] ?? {
          x: 2 + (idx % 2),
          y: Math.min(currentRoom.height - 2, 2 + Math.floor(idx / 2)),
        };
        nextPositions[char.id] = { x: spawn.x, y: spawn.y };
      });
      room.heroPositions = nextPositions;
      return;
    }

    const blocked = new Set(currentRoom.obstacles.map((o) => tileKey(o.x, o.y)));
    if (!currentRoom.cleared && currentRoom.monsterIds.length > 0) {
      for (const s of currentRoom.enemySpawns.slice(0, currentRoom.monsterIds.length)) {
        blocked.add(tileKey(s.x, s.y));
      }
    }

    const midX = Math.floor(currentRoom.width / 2);
    const midY = Math.floor(currentRoom.height / 2);
    const anchor: TileCoord =
      enteredFromDirection === 'north'
        ? { x: midX, y: 1 }
        : enteredFromDirection === 'south'
          ? { x: midX, y: currentRoom.height - 2 }
          : enteredFromDirection === 'west'
            ? { x: 1, y: midY }
            : { x: currentRoom.width - 2, y: midY };

    const candidates: TileCoord[] = [];
    for (let y = 1; y < currentRoom.height - 1; y++) {
      for (let x = 1; x < currentRoom.width - 1; x++) {
        if (!blocked.has(tileKey(x, y))) candidates.push({ x, y });
      }
    }
    candidates.sort((a, b) => manhattanDistance(a, anchor) - manhattanDistance(b, anchor));

    chars.forEach((char, idx) => {
      const tile = candidates[idx] ?? anchor;
      nextPositions[char.id] = { x: tile.x, y: tile.y };
    });
    room.heroPositions = nextPositions;
  }

  /** Free movement during exploration (blocked by walls, uncleared monsters, and other heroes). */
  moveExploringHero(
    room: ActiveRoom,
    uid: string,
    to: TileCoord,
  ): { ok: boolean; error?: string } {
    if (room.status !== 'exploring' || !room.dungeonGraph || !room.currentRoomId) {
      return { ok: false, error: 'Not currently exploring.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const currentRoom = room.dungeonGraph.rooms[room.currentRoomId];
    if (!currentRoom) return { ok: false, error: 'Room not found.' };

    if (to.x <= 0 || to.y <= 0 || to.x >= currentRoom.width - 1 || to.y >= currentRoom.height - 1) {
      return { ok: false, error: 'Cannot walk into outer wall.' };
    }
    const blocked = new Set(currentRoom.obstacles.map((o) => tileKey(o.x, o.y)));
    if (blocked.has(tileKey(to.x, to.y))) {
      return { ok: false, error: 'Tile is blocked.' };
    }
    if (!currentRoom.cleared && currentRoom.monsterIds.length > 0) {
      const monsterTiles = new Set(
        currentRoom.enemySpawns.slice(0, currentRoom.monsterIds.length).map((s) => tileKey(s.x, s.y)),
      );
      if (monsterTiles.has(tileKey(to.x, to.y))) {
        return { ok: false, error: 'Monsters occupy that tile — click Start Fight to engage!' };
      }
    }
    const otherHeroTiles = Object.entries(room.heroPositions)
      .filter(([cid]) => cid !== char.id)
      .map(([, pos]) => tileKey(pos.x, pos.y));
    if (otherHeroTiles.includes(tileKey(to.x, to.y))) {
      return { ok: false, error: 'Another hero is standing there.' };
    }

    room.heroPositions[char.id] = { x: to.x, y: to.y };
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  /** Interacts with a specific room prop (chest/altar/torch/rubble). Requires adjacency! */
  async interactWithProp(
    room: ActiveRoom,
    uid: string,
    propId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (room.status !== 'exploring' || !room.dungeonGraph || !room.currentRoomId) {
      return { ok: false, error: 'Not currently exploring.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const currentRoom = room.dungeonGraph.rooms[room.currentRoomId];
    if (!currentRoom) return { ok: false, error: 'Room not found.' };

    const prop = currentRoom.props.find((p) => p.id === propId);
    if (!prop) return { ok: false, error: 'Object not found in this room.' };
    if (prop.interacted) {
      return { ok: false, error: `${prop.label} has already been searched.` };
    }

    const pos = room.heroPositions[char.id] ?? currentRoom.heroSpawns[0] ?? { x: 2, y: 2 };
    if (manhattanDistance(pos, { x: prop.x, y: prop.y }) > 1) {
      return { ok: false, error: `Walk next to ${prop.label} on the map first!` };
    }

    if (prop.kind === 'statue' && currentRoom.roomType === 'story' && !currentRoom.storyDiscovered) {
      return this.examineLore(room, uid);
    }

    prop.interacted = true;

    if (prop.kind === 'chest') {
      const heroes = Object.values(room.characters);
      const tier = getPartyTier(getAveragePartyLevel(room.characters));
      const isVault = currentRoom.roomType === 'treasure';
      const goldEach = isVault ? 30 * tier : 15;

      for (const h of heroes) {
        h.gold += goldEach;
        if (isVault) {
          const drop = rollConsumableDrop(this.rng);
          h.inventory = addItemToInventory(h.inventory, drop.id, 1);
          const vaultEquip = rollClassMatchedEquipment(h.classId, 'uncommon', this.rng);
          if (vaultEquip) {
            h.inventory = addItemToInventory(h.inventory, `equip:${vaultEquip.id}`, 1);
          }
        }
      }

      const consumable = isVault ? null : rollConsumableDrop(this.rng);
      let equipName: string | undefined;
      if (!isVault && consumable) {
        char.inventory = addItemToInventory(char.inventory, consumable.id, 1);
        const equip = rollClassMatchedEquipment(char.classId, 'common', this.rng);
        if (equip) {
          char.inventory = addItemToInventory(char.inventory, `equip:${equip.id}`, 1);
          equipName = equip.name;
        }
      }

      const allChestsOpened = currentRoom.props
        .filter((p) => p.kind === 'chest')
        .every((p) => p.interacted);
      if (allChestsOpened) currentRoom.looted = true;

      const msg = isVault
        ? `${char.name} unlocks ${prop.label}! Vault treasure: ${goldEach}g, a potion, and uncommon class gear for every hero!`
        : equipName
          ? `${char.name} opens ${prop.label}! Found ${goldEach}g each, ${consumable!.name}, and ${equipName}!`
          : `${char.name} opens ${prop.label}! Found ${goldEach}g each and ${consumable!.name}!`;
      this.deps.emitter.appendLog(room, { kind: 'loot', speaker: char.name, text: msg });
      this.speakNarrationAsync(room, msg);
      await this.deps.emitter.persist(room);
      this.deps.emitter.broadcastHydrate(room);
      return { ok: true };
    }

    const propDesc = prop.description || `You examine ${prop.label} closely.`;
    this.deps.emitter.appendLog(room, {
      kind: 'narration',
      speaker: 'DM',
      text: `${char.name} inspects ${prop.label}. ${propDesc}`,
    });
    this.speakNarrationAsync(room, propDesc);
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  startLeadVoice(room: ActiveRoom, uid: string): { ok: boolean; error?: string } {
    if (room.status !== 'exploring') {
      return { ok: false, error: 'Not currently exploring.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };

    const v = room.explorationVoice;
    if (v.phase !== 'idle') {
      return { ok: false, error: 'Another player already holds the action window.' };
    }

    this.clearVoiceTimer(room);
    const now = Date.now();
    v.phase = 'lead_capturing';
    v.lead = {
      characterId: char.id,
      characterName: char.name,
      source: 'voice',
      text: '(speaking...)',
    };
    v.reactorCharacterId = null;
    v.reactorCharacterName = null;
    v.reactor = null;
    v.pendingDoorRoomId = null;
    v.windowExpiresAt = now + REACT_WINDOW_MS;

    this.deps.emitter.emitVoiceState(room);
    return { ok: true };
  }

  cancelLeadVoice(room: ActiveRoom, uid: string): void {
    const char = this.requireChar(room, uid);
    if (!char) return;
    const v = room.explorationVoice;
    if (v.phase === 'lead_capturing' && v.lead?.characterId === char.id) {
      this.clearVoiceTimer(room);
      room.explorationVoice = createIdleVoiceState();
      this.deps.emitter.emitVoiceState(room);
    }
  }

  async submitLeadVoice(
    room: ActiveRoom,
    uid: string,
    audioBase64: string,
    mimeType: string,
  ): Promise<{ ok: boolean; transcript?: string; error?: string }> {
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const v = room.explorationVoice;
    if (v.phase !== 'lead_capturing' || v.lead?.characterId !== char.id) {
      return { ok: false, error: 'You are not the active Lead speaker.' };
    }

    let transcript = 'I inspect the chamber.';
    try {
      transcript = await this.deps.ai.transcribeAudio(audioBase64, mimeType);
    } catch (err) {
      console.error('[voice] STT failed:', err);
      transcript = 'I look around cautiously.';
    }
    this.openReactWindowAfterLead(room, {
      characterId: char.id,
      characterName: char.name,
      source: 'voice',
      text: transcript,
    });
    return { ok: true, transcript };
  }

  submitLeadAction(
    room: ActiveRoom,
    uid: string,
    source: 'text' | 'chip',
    text: string,
  ): { ok: boolean; error?: string } {
    if (room.status !== 'exploring') {
      return { ok: false, error: 'Not currently exploring.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const trimmed = text.trim();
    if (!trimmed) return { ok: false, error: 'Action cannot be empty.' };

    const v = room.explorationVoice;
    if (v.phase !== 'idle') {
      return { ok: false, error: 'Action window is currently busy.' };
    }

    const currentRoom =
      room.dungeonGraph && room.currentRoomId
        ? room.dungeonGraph.rooms[room.currentRoomId]
        : undefined;
    const lower = trimmed.toLowerCase();
    if (currentRoom && source === 'chip') {
      if (lower.includes('inspect') && currentRoom.inspected) {
        return { ok: false, error: 'You have already inspected this room.' };
      }
      if ((lower.includes('loot') || lower.includes('search')) && currentRoom.looted) {
        return { ok: false, error: 'You have already looted this room.' };
      }
    }

    this.openReactWindowAfterLead(room, {
      characterId: char.id,
      characterName: char.name,
      source,
      text: trimmed,
    });
    return { ok: true };
  }

  /** Attempts a deterministic skill check to disarm an armed Trap room mechanism. */
  async disarmTrap(room: ActiveRoom, uid: string): Promise<{ ok: boolean; error?: string }> {
    if (room.status !== 'exploring' || !room.dungeonGraph || !room.currentRoomId) {
      return { ok: false, error: 'Not currently exploring.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const currentRoom = room.dungeonGraph.rooms[room.currentRoomId];
    const trap = currentRoom?.trap;
    if (!currentRoom || !trap) {
      return { ok: false, error: 'No trap found in this room.' };
    }
    if (trap.disarmed || trap.triggered) {
      return { ok: false, error: 'This trap has already been handled.' };
    }

    const effectiveDc = Math.max(5, trap.dc + DIFFICULTY_CONFIGS[room.difficulty].skillDcMod);
    const bonus = computeEffectiveStats(char).skillCheckBonus;
    const rawD20 = this.rng.int(1, 20);
    const total = rawD20 + bonus;
    const passed = rawD20 === 20 || (rawD20 !== 1 && total >= effectiveDc);
    const tier = getPartyTier(getAveragePartyLevel(room.characters));

    if (passed) {
      trap.disarmed = true;
      currentRoom.inspected = true;
      for (const p of currentRoom.props) {
        if (p.kind === 'lever') p.interacted = true;
      }
      const xpGain = 20 * tier;
      for (const h of Object.values(room.characters)) {
        h.xp += xpGain;
      }
      const summary = `${char.name} disarms ${trap.name}! (+${xpGain} XP each)`;
      this.deps.emitter.emitSkillCheck(room, {
        actorCharacterId: char.id,
        actorName: char.name,
        checkType: trap.stat,
        rawD20,
        bonus,
        total,
        dc: effectiveDc,
        passed: true,
        summary,
      });
      this.deps.emitter.appendLog(room, {
        kind: 'roll',
        speaker: char.name,
        text: `${trap.stat.toUpperCase()} d20(${rawD20})+${bonus}=${total} vs DC ${effectiveDc} — ${summary}`,
      });
      this.speakNarrationAsync(room, summary);
    } else {
      const dmg = await this.triggerRoomTrap(room, currentRoom, `${char.name} slips while disarming`);
      const summary = `${char.name} triggers ${trap.name}! Party takes ${dmg} trap damage.`;
      this.deps.emitter.emitSkillCheck(room, {
        actorCharacterId: char.id,
        actorName: char.name,
        checkType: trap.stat,
        rawD20,
        bonus,
        total,
        dc: effectiveDc,
        passed: false,
        summary,
      });
    }

    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  private async triggerRoomTrap(
    room: ActiveRoom,
    trapRoom: DungeonRoom,
    reason: string,
  ): Promise<number> {
    const trap = trapRoom.trap;
    if (!trap || trap.disarmed || trap.triggered) return 0;
    trap.triggered = true;
    trapRoom.inspected = true;
    for (const p of trapRoom.props) {
      if (p.kind === 'lever') p.interacted = true;
    }
    const dmg = this.rng.rollDice(
      trap.damageDice.count,
      trap.damageDice.sides,
      trap.damageDice.flat ?? 0,
    ).total;
    for (const h of Object.values(room.characters)) {
      if (h.currentHp > 0) {
        h.currentHp = Math.max(1, h.currentHp - dmg);
      }
    }
    const msg = `${reason} — ${trap.name} springs! Living heroes take ${dmg} damage (down to 1 HP minimum).`;
    this.deps.emitter.appendLog(room, { kind: 'combat', speaker: 'Trap', text: msg });
    await this.speakNarration(room, msg);
    return dmg;
  }

  /** Examines a Story Room's lore beat once, speaking it aloud and granting a one-time recovery boon. */
  async examineLore(room: ActiveRoom, uid: string): Promise<{ ok: boolean; error?: string }> {
    if (room.status !== 'exploring' || !room.dungeonGraph || !room.currentRoomId) {
      return { ok: false, error: 'Not currently exploring.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const currentRoom = room.dungeonGraph.rooms[room.currentRoomId];
    if (!currentRoom || currentRoom.roomType !== 'story') {
      return { ok: false, error: 'No lore monument in this room.' };
    }
    if (currentRoom.storyDiscovered) {
      return { ok: false, error: 'This story clue has already been discovered.' };
    }
    if (room.activeDilemma) {
      return { ok: false, error: 'A moral dilemma vote is already in progress.' };
    }

    const fallbackTemplate = STORY_DILEMMA_TEMPLATES[0]!;
    const dilemma = currentRoom.dilemma ?? {
      id: `${currentRoom.id}_${fallbackTemplate.id}`,
      title: fallbackTemplate.title,
      prompt: fallbackTemplate.prompt,
      choices: fallbackTemplate.choices.map((c) => ({ ...c })),
    };
    const timeoutMs = this.deps.dilemmaTimeoutMs ?? DILEMMA_VOTE_TIMEOUT_MS;
    room.activeDilemma = {
      id: dilemma.id,
      roomId: currentRoom.id,
      roomName: currentRoom.name,
      title: dilemma.title,
      prompt: dilemma.prompt,
      choices: dilemma.choices.map((c) => ({ ...c })),
      initiatorCharacterId: char.id,
      initiatorName: char.name,
      votes: {},
      expiresAt: Date.now() + timeoutMs,
    };

    if (room.dilemmaTimer) clearTimeout(room.dilemmaTimer);
    room.dilemmaTimer = setTimeout(() => {
      void this.resolveActiveDilemma(room);
    }, timeoutMs);

    const intro = `${char.name} uncovers a moral dilemma in ${currentRoom.name}: ${dilemma.title} — ${dilemma.prompt}`;
    this.deps.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: intro });
    this.speakNarrationAsync(room, `${dilemma.title}. ${dilemma.prompt}`);
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  async castDilemmaVote(
    room: ActiveRoom,
    uid: string,
    choiceId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (room.status !== 'exploring' || !room.activeDilemma) {
      return { ok: false, error: 'No moral dilemma is open for voting.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const dilemma = room.activeDilemma;
    if (!dilemma.choices.some((c) => c.id === choiceId)) {
      return { ok: false, error: 'Invalid dilemma choice.' };
    }

    dilemma.votes[char.id] = choiceId;
    this.deps.emitter.broadcastHydrate(room);

    const eligibleChars = Array.from(room.players.values())
      .filter((p) => p.connected && p.characterId && (room.characters[p.characterId]?.currentHp ?? 0) > 0)
      .map((p) => p.characterId!);
    const totalNeeded = eligibleChars.length > 0 ? eligibleChars : [char.id];
    const allVoted = totalNeeded.every((cid) => Boolean(dilemma.votes[cid]));

    if (allVoted) {
      await this.resolveActiveDilemma(room);
    }
    return { ok: true };
  }

  async resolveActiveDilemma(room: ActiveRoom): Promise<void> {
    if (room.dilemmaTimer) {
      clearTimeout(room.dilemmaTimer);
      room.dilemmaTimer = null;
    }
    const active = room.activeDilemma;
    if (!active) return;
    room.activeDilemma = null;

    const currentRoom = room.dungeonGraph?.rooms[active.roomId];
    const counts = new Map<string, number>();
    for (const choice of active.choices) {
      counts.set(choice.id, 0);
    }
    for (const votedId of Object.values(active.votes)) {
      if (counts.has(votedId)) {
        counts.set(votedId, (counts.get(votedId) ?? 0) + 1);
      }
    }

    let maxVotes = -1;
    let tiedIds: string[] = [];
    for (const choice of active.choices) {
      const c = counts.get(choice.id) ?? 0;
      if (c > maxVotes) {
        maxVotes = c;
        tiedIds = [choice.id];
      } else if (c === maxVotes) {
        tiedIds.push(choice.id);
      }
    }

    const initiatorVote = active.votes[active.initiatorCharacterId];
    const firstVotedTie = Object.values(active.votes).find((vid) => tiedIds.includes(vid));
    const winningId =
      tiedIds.length === 1
        ? tiedIds[0]!
        : initiatorVote && tiedIds.includes(initiatorVote)
          ? initiatorVote
          : (firstVotedTie ?? tiedIds[0] ?? active.choices[0]!.id);
    const chosen = active.choices.find((c) => c.id === winningId) ?? active.choices[0]!;

    const tier = getPartyTier(getAveragePartyLevel(room.characters));
    const heroes = Object.values(room.characters);
    const nowIso = new Date().toISOString();
    let consequence = '';

    const storyState = room.party ? ensureStoryState(room.party, tier) : null;
    switch (chosen.effectTag) {
      case 'heal':
        for (const h of heroes) {
          if (h.currentHp > 0) {
            h.currentHp = Math.min(h.maxHp, h.currentHp + Math.max(4, Math.round(h.maxHp * 0.25)));
            h.currentMp = Math.min(h.maxMp, h.currentMp + Math.max(2, Math.round(h.maxMp * 0.25)));
          }
        }
        consequence = 'Restorative light sweeps over the party (+25% HP & MP).';
        break;
      case 'boon':
        for (const h of heroes) {
          if (h.currentHp > 0) {
            h.currentHp = Math.min(h.maxHp, h.currentHp + Math.max(3, Math.round(h.maxHp * 0.15)));
            h.currentMp = Math.min(h.maxMp, h.currentMp + Math.max(1, Math.round(h.maxMp * 0.15)));
          }
        }
        consequence = 'A protective blessing restores +15% HP & MP to every hero.';
        break;
      case 'gold': {
        const goldEach = 25 * tier;
        for (const h of heroes) h.gold += goldEach;
        consequence = `Each hero claims ${goldEach}g from the chamber!`;
        break;
      }
      case 'clue': {
        for (const h of heroes) {
          if (h.currentHp > 0) {
            h.currentMp = Math.min(h.maxMp, h.currentMp + Math.max(1, Math.round(h.maxMp * 0.1)));
          }
        }
        const clueText =
          currentRoom?.storyBeat ??
          `Evidence from ${active.title} points directly toward your Nemesis's stronghold.`;
        if (storyState) {
          storyState.nemesis.trailProgress = Math.min(
            storyState.nemesis.trailThreshold,
            storyState.nemesis.trailProgress + 1,
          );
          storyState.activeClues = [
            ...storyState.activeClues.slice(-7),
            {
              id: randomUUID(),
              text: clueText,
              advancesNemesis: true,
              source: 'story_room',
              createdAt: nowIso,
            },
          ];
        }
        consequence = `Clue uncovered (+1 Nemesis trail, +10% MP): ${clueText}`;
        break;
      }
      case 'nemesis_anger': {
        const goldEach = 35 * tier;
        for (const h of heroes) h.gold += goldEach;
        if (storyState) {
          storyState.nemesis.trailProgress = Math.min(
            storyState.nemesis.trailThreshold,
            storyState.nemesis.trailProgress + 1,
          );
          storyState.nemesis.lastReaction = `Incensed by your choice at ${active.title}.`;
        }
        consequence = `Claimed ${goldEach}g each — and angered your Nemesis (+1 trail)!`;
        break;
      }
      case 'risk_trap': {
        const goldEach = 30 * tier;
        for (const h of heroes) h.gold += goldEach;
        const initiator = room.characters[active.initiatorCharacterId];
        if (initiator && initiator.currentHp > 1) {
          const nick = Math.max(1, Math.min(initiator.currentHp - 1, Math.round(initiator.maxHp * 0.15)));
          initiator.currentHp -= nick;
          consequence = `Gained ${goldEach}g each, though a spark singes ${initiator.name} for ${nick} HP.`;
        } else {
          consequence = `Gained ${goldEach}g each from the risky gambit!`;
        }
        break;
      }
    }

    if (currentRoom) {
      currentRoom.storyDiscovered = true;
      currentRoom.inspected = true;
      for (const p of currentRoom.props) {
        if (p.kind === 'statue') p.interacted = true;
      }
    }

    if (storyState) {
      storyState.decisions = [
        ...storyState.decisions.slice(-5),
        {
          id: randomUUID(),
          roomName: active.roomName,
          title: active.title,
          chosenLabel: chosen.label,
          consequence,
          timestamp: nowIso,
        },
      ];
      storyState.chronicle = [
        ...storyState.chronicle.slice(-19),
        {
          id: randomUUID(),
          timestamp: nowIso,
          kind: 'dilemma',
          title: `${active.title}: ${chosen.label}`,
          summary: consequence,
        },
      ];
    }

    const tieNote = tiedIds.length > 1 ? ' (Tie broken to initiating hero)' : '';
    const msg = `Party chose "${chosen.label}"${tieNote}! ${consequence}`;
    this.deps.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: msg });
    this.speakNarrationAsync(room, msg);
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
  }

  initiateEnterDoor(
    room: ActiveRoom,
    uid: string,
    targetRoomId: string,
  ): { ok: boolean; error?: string } {
    if (room.status !== 'exploring' || !room.dungeonGraph || !room.currentRoomId) {
      return { ok: false, error: 'Cannot enter door right now.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const currentRoom = room.dungeonGraph.rooms[room.currentRoomId];
    const door = currentRoom?.doors.find((d) => d.targetRoomId === targetRoomId);
    const targetRoom = room.dungeonGraph.rooms[targetRoomId];
    if (!currentRoom || !door || door.locked || !targetRoom) {
      return { ok: false, error: 'Door is unavailable.' };
    }
    // No sneaking past living monsters into unvisited rooms! (Retreat to visited rooms allowed.)
    if (!currentRoom.cleared && currentRoom.monsterIds.length > 0 && !targetRoom.visited) {
      return {
        ok: false,
        error: 'Defeat the monsters before advancing into unexplored rooms!',
      };
    }
    if (room.explorationVoice.phase !== 'idle') {
      return { ok: false, error: 'Action window is currently busy.' };
    }

    this.openReactWindowAfterLead(room, {
      characterId: char.id,
      characterName: char.name,
      source: 'door',
      text: `opens ${door.label} to ${targetRoom.visited ? `return to ${targetRoom.name}` : 'advance the party'}!`,
      targetRoomId,
    });
    return { ok: true };
  }

  private openReactWindowAfterLead(room: ActiveRoom, lead: ExplorationActionInput): void {
    this.clearVoiceTimer(room);
    const v = room.explorationVoice;
    v.lead = lead;
    v.pendingDoorRoomId = lead.source === 'door' ? (lead.targetRoomId ?? null) : null;

    this.deps.emitter.appendLog(room, {
      kind: 'voice',
      speaker: lead.characterName,
      text: lead.text,
    });

    // If a teammate already pressed React simultaneously during lead_capturing, move straight to react_capturing!
    if (v.reactorCharacterId) {
      if (v.pendingDoorRoomId) {
        // Reacting to a door cancels the transition immediately so party can prep.
        this.cancelDoorForPrep(room, v.reactorCharacterName ?? 'A teammate');
        return;
      }
      v.phase = 'react_capturing';
      v.windowExpiresAt = null;
      this.deps.emitter.emitVoiceState(room);
      return;
    }

    v.phase = 'react_window';
    v.windowExpiresAt = Date.now() + REACT_WINDOW_MS;
    this.deps.emitter.emitVoiceState(room);

    room.voiceTimer = setTimeout(() => {
      void this.onReactWindowExpired(room);
    }, REACT_WINDOW_MS);
  }

  claimReact(room: ActiveRoom, uid: string): { ok: boolean; error?: string } {
    if (room.status !== 'exploring') {
      return { ok: false, error: 'Not currently exploring.' };
    }
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const v = room.explorationVoice;

    if (v.lead?.characterId === char.id) {
      return { ok: false, error: 'You cannot react to your own action.' };
    }

    // Strict 1 Lead + 1 Reactor — reject any third player!
    if (v.reactorCharacterId && v.reactorCharacterId !== char.id) {
      this.deps.emitter.toastToUid(
        room,
        uid,
        'Only one reaction is allowed per action window.',
        'warn',
      );
      return { ok: false, error: 'Only one reaction is permitted.' };
    }

    if (v.phase === 'lead_capturing') {
      // Simultaneous press within 3s of Lead starting -> reserve Reactor slot
      v.reactorCharacterId = char.id;
      v.reactorCharacterName = char.name;
      this.deps.emitter.emitVoiceState(room);
      return { ok: true };
    }

    if (v.phase === 'react_window') {
      this.clearVoiceTimer(room);
      v.reactorCharacterId = char.id;
      v.reactorCharacterName = char.name;

      // Door transition paused immediately for prep!
      if (v.pendingDoorRoomId) {
        this.cancelDoorForPrep(room, char.name);
        return { ok: true };
      }

      v.phase = 'react_capturing';
      v.windowExpiresAt = null;
      this.deps.emitter.emitVoiceState(room);
      return { ok: true };
    }

    return { ok: false, error: 'No active reaction window.' };
  }

  private cancelDoorForPrep(room: ActiveRoom, reactorName: string): void {
    this.clearVoiceTimer(room);
    this.deps.emitter.appendLog(room, {
      kind: 'system',
      text: `${reactorName} calls "Hold on!" — door transition paused so the party can prepare.`,
    });
    room.explorationVoice = createIdleVoiceState();
    this.deps.emitter.emitVoiceState(room);
  }

  async submitReactVoice(
    room: ActiveRoom,
    uid: string,
    audioBase64: string,
    mimeType: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const v = room.explorationVoice;
    if (v.phase !== 'react_capturing' || v.reactorCharacterId !== char.id) {
      return { ok: false, error: 'You are not the active Reactor.' };
    }
    let transcript = 'I step in to hold them back!';
    try {
      transcript = await this.deps.ai.transcribeAudio(audioBase64, mimeType);
    } catch {
      // keep default
    }
    return this.submitReactText(room, uid, transcript, 'voice');
  }

  async submitReactText(
    room: ActiveRoom,
    uid: string,
    text: string,
    source: 'text' | 'voice' = 'text',
  ): Promise<{ ok: boolean; error?: string }> {
    const char = this.requireChar(room, uid);
    if (!char) return { ok: false, error: 'Character not found.' };
    const v = room.explorationVoice;
    if (v.phase !== 'react_capturing' || v.reactorCharacterId !== char.id) {
      return { ok: false, error: 'You are not the active Reactor.' };
    }
    const trimmed = text.trim();
    if (!trimmed) return { ok: false, error: 'Reaction cannot be empty.' };

    v.reactor = {
      characterId: char.id,
      characterName: char.name,
      source,
      text: trimmed,
    };
    this.deps.emitter.appendLog(room, {
      kind: 'voice',
      speaker: `${char.name} (React)`,
      text: trimmed,
    });
    await this.resolveAiTurn(room);
    return { ok: true };
  }

  private async onReactWindowExpired(room: ActiveRoom): Promise<void> {
    room.voiceTimer = null;
    const v = room.explorationVoice;
    if (v.phase !== 'react_window' || !v.lead) return;

    // Door transition completes unopposed -> move entire party together!
    if (v.pendingDoorRoomId && room.dungeonGraph) {
      const targetId = v.pendingDoorRoomId;
      room.explorationVoice = createIdleVoiceState();
      this.deps.emitter.emitVoiceState(room);
      await this.movePartyToRoom(room, targetId);
      return;
    }

    await this.resolveAiTurn(room);
  }

  private async movePartyToRoom(room: ActiveRoom, targetRoomId: string): Promise<void> {
    if (!room.dungeonGraph) return;
    const prevRoom = room.currentRoomId ? room.dungeonGraph.rooms[room.currentRoomId] : undefined;
    const targetRoom = room.dungeonGraph.rooms[targetRoomId];
    if (!targetRoom) return;

    const traversedDoor = prevRoom?.doors.find((d) => d.targetRoomId === targetRoomId);
    const enteredFromDir = traversedDoor?.direction
      ? getOppositeDirection(traversedDoor.direction)
      : undefined;

    // Rushing forward out of an armed Trap room triggers the trap once!
    if (
      prevRoom?.trap &&
      !prevRoom.trap.disarmed &&
      !prevRoom.trap.triggered &&
      !targetRoom.visited
    ) {
      await this.triggerRoomTrap(room, prevRoom, 'The party rushes forward');
    }

    const nowMs = Date.now();
    const elapsed =
      room.startedAtMs !== null
        ? Math.floor((nowMs - room.startedAtMs) / 1000)
        : room.elapsedSeconds;
    room.elapsedSeconds = elapsed;

    // Boss steering only redirects forward exploration into unvisited rooms
    const steerToBoss =
      !targetRoom.visited && shouldSteerToBoss(elapsed, room.targetDurationMinutes);
    const chosenRoom =
      steerToBoss && !room.dungeonGraph.rooms[room.dungeonGraph.bossRoomId]?.cleared
        ? room.dungeonGraph.rooms[room.dungeonGraph.bossRoomId]!
        : targetRoom;

    const wasVisited = chosenRoom.visited;
    chosenRoom.visited = true;
    room.currentRoomId = chosenRoom.id;
    this.initRoomHeroPositions(room, enteredFromDir);

    if (wasVisited) {
      // Backtracking never respawns monsters, refills loot, or replays first-entry narration!
      this.deps.emitter.appendLog(room, {
        kind: 'system',
        text: `The party returns to ${chosenRoom.name}.`,
      });
      await this.deps.emitter.persist(room);
      if (!chosenRoom.cleared && chosenRoom.monsterIds.length > 0) {
        await this.deps.onStartCombat(room, {
          isAmbush: false,
          reason: `Returning to ${chosenRoom.name}`,
        });
        return;
      }
      this.deps.emitter.broadcastHydrate(room);
      return;
    }

    const transitionText = chosenRoom.transitionStory
      ? `${chosenRoom.transitionStory} ${chosenRoom.description}`
      : chosenRoom.description;
    const fullEntryText = steerToBoss
      ? `Time grows short! The passage opens into ${chosenRoom.name}. ${transitionText}`
      : `The party travels onward into ${chosenRoom.name}. ${transitionText}`;

    this.deps.emitter.appendLog(room, {
      kind: 'narration',
      speaker: 'DM',
      text: fullEntryText,
    });

    await this.deps.emitter.persist(room);
    this.speakNarrationAsync(room, fullEntryText);

    // Uncleared combat/boss rooms launch directly into Phase 0 combat telegraph!
    if (!chosenRoom.cleared && chosenRoom.monsterIds.length > 0) {
      await this.deps.onStartCombat(room, {
        isAmbush: false,
        reason: `Entering ${chosenRoom.name}`,
      });
      return;
    }
    this.deps.emitter.broadcastHydrate(room);
  }

  private async resolveAiTurn(room: ActiveRoom): Promise<void> {
    if (!room.dungeonGraph || !room.currentRoomId || !room.explorationVoice.lead) {
      room.explorationVoice = createIdleVoiceState();
      this.deps.emitter.emitVoiceState(room);
      return;
    }
    const currentRoom = room.dungeonGraph.rooms[room.currentRoomId];
    if (!currentRoom) return;

    const lead = room.explorationVoice.lead;
    const reactor = room.explorationVoice.reactor;
    room.explorationVoice.phase = 'resolving_ai_dm';
    room.explorationVoice.windowExpiresAt = null;
    this.deps.emitter.emitVoiceState(room);

    const nowMs = Date.now();
    const elapsed =
      room.startedAtMs !== null
        ? Math.floor((nowMs - room.startedAtMs) / 1000)
        : room.elapsedSeconds;
    const bossSteeringActive = shouldSteerToBoss(elapsed, room.targetDurationMinutes);

    const chars = Object.values(room.characters).map((c) => ({
      id: c.id,
      name: c.name,
      raceId: c.raceId,
      classId: c.classId,
      currentHp: c.currentHp,
      maxHp: c.maxHp,
    }));

    const aiResponse = await this.deps.ai.resolveExploration({
      room: currentRoom,
      difficulty: room.difficulty,
      bossSteeringActive,
      storySummary: buildCompactStorySummary(
        room.party?.storyState,
        room.dungeonGraph,
        room.party?.originStory ?? room.originStory,
      ),
      lead,
      reactor,
      characters: chars,
      recentLog: room.logEntries.slice(-6).map((e) => e.text),
    });

    // Mark inspected / looted so completed room actions gray out and never repeat
    const leadLower = lead.text.toLowerCase();
    if (leadLower.includes('inspect') || leadLower.includes('look around')) {
      currentRoom.inspected = true;
    }
    if (
      leadLower.includes('loot') ||
      leadLower.includes('chest') ||
      leadLower.includes('search for loot') ||
      aiResponse.effects.some((e) => e.type === 'grantGold' || e.type === 'grantItem')
    ) {
      currentRoom.looted = true;
      for (const prop of currentRoom.props) {
        if (prop.kind === 'chest') prop.interacted = true;
      }
    }

    await this.applyAiResponse(room, aiResponse);
  }

  private async applyAiResponse(room: ActiveRoom, res: AiDmResponse): Promise<void> {
    this.deps.emitter.appendLog(room, {
      kind: 'narration',
      speaker: 'DM',
      text: res.narration,
    });
    this.speakNarrationAsync(room, res.narration);

    // Deterministic skill check / opposed check
    if (res.skillCheck) {
      const check = res.skillCheck;
      const actor = room.characters[check.actorCharacterId] ?? Object.values(room.characters)[0];
      if (actor) {
        const diffMod = DIFFICULTY_CONFIGS[room.difficulty].skillDcMod;
        const effectiveDc = Math.max(5, check.dc + diffMod);
        const actorBonus = computeEffectiveStats(actor).skillCheckBonus;
        const rawD20 = this.rng.int(1, 20);
        const total = rawD20 + actorBonus;

        let rollResult: SkillCheckRollResult;
        if (check.opposedCharacterId && room.characters[check.opposedCharacterId]) {
          const opp = room.characters[check.opposedCharacterId]!;
          const oppBonus = computeEffectiveStats(opp).skillCheckBonus;
          const oppRaw = this.rng.int(1, 20);
          const oppTotal = oppRaw + oppBonus;
          const passed = total >= oppTotal;
          rollResult = {
            actorCharacterId: actor.id,
            actorName: actor.name,
            checkType: check.checkType,
            dc: oppTotal,
            rawD20,
            bonus: actorBonus,
            total,
            opposedName: opp.name,
            opposedRawD20: oppRaw,
            opposedBonus: oppBonus,
            opposedTotal: oppTotal,
            passed,
            summary: passed ? check.onPassSummary : check.onFailSummary,
          };
        } else {
          const passed = total >= effectiveDc;
          rollResult = {
            actorCharacterId: actor.id,
            actorName: actor.name,
            checkType: check.checkType,
            dc: effectiveDc,
            rawD20,
            bonus: actorBonus,
            total,
            passed,
            summary: passed ? check.onPassSummary : check.onFailSummary,
          };
        }

        this.deps.emitter.emitSkillCheck(room, rollResult);
        this.deps.emitter.appendLog(room, {
          kind: 'roll',
          speaker: actor.name,
          text: rollResult.opposedName
            ? `${check.checkType.toUpperCase()} Opposed: ${actor.name} (${rawD20}+${actorBonus}=${total}) vs ${rollResult.opposedName} (${rollResult.opposedRawD20}+${rollResult.opposedBonus}=${rollResult.opposedTotal}) -> ${rollResult.passed ? 'WIN' : 'STOPPED'}`
            : `${check.checkType.toUpperCase()} Check: ${rawD20}+${actorBonus}=${total} vs DC ${effectiveDc} -> ${rollResult.passed ? 'PASS' : 'FAIL'}`,
        });
        this.deps.emitter.appendLog(room, {
          kind: 'narration',
          speaker: 'DM',
          text: `${rollResult.passed ? 'SUCCESS' : 'FAILED'}: ${rollResult.summary}`,
        });
        this.speakNarrationAsync(room, rollResult.summary);
      }
    }

    // Apply validated structured effects
    for (const eff of res.effects) {
      if (eff.type === 'grantGold') {
        const heroes = Object.values(room.characters);
        const share = Math.max(1, Math.floor(eff.amount / Math.max(1, heroes.length)));
        for (const h of heroes) {
          h.gold += share;
        }
        this.deps.emitter.appendLog(room, {
          kind: 'loot',
          text: `Found ${eff.amount} gold (${share} each).`,
        });
      } else if (eff.type === 'grantItem') {
        const target = room.characters[eff.characterId] ?? Object.values(room.characters)[0];
        if (target) {
          const consumable = rollConsumableDrop(this.rng);
          target.inventory = addItemToInventory(target.inventory, consumable.id, 1);
          const equip = rollClassMatchedEquipment(target.classId, eff.rarity, this.rng);
          if (equip) {
            target.inventory = addItemToInventory(target.inventory, `equip:${equip.id}`, 1);
          }
          this.deps.emitter.appendLog(room, {
            kind: 'loot',
            speaker: target.name,
            text: equip
              ? `Found ${consumable.name} & ${equip.name}!`
              : `Found ${consumable.name}!`,
          });
        }
      } else if (eff.type === 'revealProp') {
        const currentRoom =
          room.dungeonGraph && room.currentRoomId
            ? room.dungeonGraph.rooms[room.currentRoomId]
            : undefined;
        const prop = currentRoom?.props.find((p) => p.id === eff.propId);
        if (prop) {
          prop.description = eff.description;
        }
        this.deps.emitter.appendLog(room, {
          kind: 'narration',
          speaker: 'DM',
          text: eff.description,
        });
      } else if (eff.type === 'applyTrapDamage') {
        const target = room.characters[eff.characterId];
        if (target) {
          target.currentHp = Math.max(1, target.currentHp - eff.amount);
          this.deps.emitter.appendLog(room, {
            kind: 'combat',
            speaker: target.name,
            text: `Trap deals ${eff.amount} damage! (${target.currentHp}/${target.maxHp} HP)`,
          });
        }
      }
    }

    room.explorationVoice = createIdleVoiceState();
    this.deps.emitter.emitVoiceState(room);
    await this.deps.emitter.persist(room);

    if (res.triggerCombat) {
      await this.deps.onStartCombat(room, {
        isAmbush: res.triggerCombat.encounterTier === 'ambush',
        reason: res.triggerCombat.reason,
      });
      return;
    }

    this.deps.emitter.broadcastHydrate(room);
  }

  /** Risky Dungeon Rest: restores 25% Max HP/MP or triggers a Difficulty-scaled ambush! */
  async attemptDungeonRest(room: ActiveRoom): Promise<{ ambushed: boolean }> {
    if (room.status !== 'exploring') return { ambushed: false };
    const diff = DIFFICULTY_CONFIGS[room.difficulty];
    const roll = this.rng.next();
    if (roll < diff.ambushChance) {
      const ambushMonsters = [
        STANDARD_TIER1_MONSTER_IDS[this.rng.int(0, STANDARD_TIER1_MONSTER_IDS.length - 1)] ??
          'goblin_scout',
        STANDARD_TIER1_MONSTER_IDS[this.rng.int(0, STANDARD_TIER1_MONSTER_IDS.length - 1)] ??
          'skeleton_guard',
      ];
      this.deps.emitter.appendLog(room, {
        kind: 'combat',
        speaker: 'DM',
        text: `Ambush! Your camp is spotted (${Math.round(diff.ambushChance * 100)}% risk on ${diff.label}) — draw your weapons!`,
      });
      this.speakNarrationAsync(room, 'Ambush! Enemies surge from the dark before you can rest.');
      await this.deps.onStartCombat(room, {
        isAmbush: true,
        monsterIdsOverride: ambushMonsters,
        reason: 'Rest Ambush',
      });
      return { ambushed: true };
    }

    for (const char of Object.values(room.characters)) {
      const hpGain = Math.ceil(char.maxHp * 0.25);
      const mpGain = Math.ceil(char.maxMp * 0.25);
      char.currentHp = Math.min(char.maxHp, char.currentHp + hpGain);
      char.currentMp = Math.min(char.maxMp, char.currentMp + mpGain);
    }

    const msg = 'The party catches its breath in silence, restoring 25% HP and MP.';
    this.deps.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: msg });
    await this.speakNarration(room, msg);
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ambushed: false };
  }

  /** Fire-and-forget narration so room transitions & exploration actions update UI instantly. */
  private speakNarrationAsync(room: ActiveRoom, text: string): void {
    void this.speakNarration(room, text);
  }

  async speakNarration(room: ActiveRoom, text: string): Promise<void> {
    try {
      const tts = await this.deps.ai.synthesizeSpeech(text);
      this.deps.emitter.emitTts(room, {
        id: randomUUID(),
        text,
        audioBase64: tts.audioBase64,
        mimeType: tts.mimeType,
      });
    } catch (err) {
      console.error('[voice] TTS failed, falling back to TV speechSynthesis:', err);
      this.deps.emitter.emitTts(room, {
        id: randomUUID(),
        text,
        audioBase64: '',
        mimeType: 'audio/wav',
      });
    }
  }
}
