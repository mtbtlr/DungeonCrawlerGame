import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  addItemToInventory,
  ClassIdSchema,
  computeEffectiveStats,
  CONSUMABLE_DEFS,
  COUCH_REACTIONS,
  createCharacterAtLevel,
  createInitialNemesis,
  createStarterCharacter,
  createTavernBrawlRoom,
  defaultRng,
  DifficultySchema,
  ensureStoryState,
  EQUIPMENT_DEFS,
  generateDungeonGraph,
  getAbilityDef,
  getPartyTier,
  isEquipmentEligibleForClass,
  pickUniqueRelicForTier,
  RaceIdSchema,
  removeItemFromInventory,
  SessionDurationSchema,
  STARTER_CONSUMABLES,
  tileKey,
  type BiomeId,
  type ClientToServerEvents,
  type Difficulty,
  type LogEntry,
  type PausedSessionSummary,
  type QuestOffer,
  type Rng,
  type SavedPartySummary,
  type ServerToClientEvents,
  type SessionDurationMinutes,
} from '@dungeon/shared';
import type { AiDmProvider } from '../ai/aiDmProvider.js';
import { buildCompactStorySummary } from '../ai/dmPrompts.js';
import type { AuthVerifier } from '../persistence/auth.js';
import type { DataStore } from '../persistence/store.js';
import { CombatController } from './combatController.js';
import { ExplorationController } from './explorationController.js';
import { TownController } from './townController.js';
import {
  buildRoomSnapshot,
  createIdleVoiceState,
  getAveragePartyLevel,
  type ActiveRoom,
  type RoomEmitter,
} from './types.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(rng: Rng): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[rng.int(0, ROOM_CODE_ALPHABET.length - 1)] ?? 'A';
  }
  return code;
}

export interface RoomManagerDeps {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  store: DataStore;
  auth: AuthVerifier;
  ai: AiDmProvider;
  rng?: Rng;
  originDelayMs?: number;
  actionDelayMs?: number;
}

export class RoomManager {
  readonly rooms = new Map<string, ActiveRoom>();
  readonly exploration: ExplorationController;
  readonly combat: CombatController;
  readonly town: TownController;
  private readonly rng: Rng;
  private readonly emitter: RoomEmitter;

  constructor(private readonly deps: RoomManagerDeps) {
    this.rng = deps.rng ?? defaultRng;

    this.emitter = {
      broadcastHydrate: (room) => {
        this.deps.io.to(room.roomCode).emit('room:hydrate', buildRoomSnapshot(room));
      },
      appendLog: (room, entry) => {
        const full: LogEntry = {
          id: randomUUID(),
          timestamp: new Date().toISOString(),
          ...entry,
        };
        room.logEntries.push(full);
        if (room.logEntries.length > 200) {
          room.logEntries.splice(0, room.logEntries.length - 200);
        }
        this.deps.io.to(room.roomCode).emit('room:log', full);
        return full;
      },
      emitVoiceState: (room) => {
        this.deps.io
          .to(room.roomCode)
          .emit('explore:voice_state', structuredClone(room.explorationVoice), Date.now());
      },
      emitSkillCheck: (room, result) => {
        this.deps.io.to(room.roomCode).emit('explore:skill_check', result);
      },
      emitTts: (room, payload) => {
        if (room.tvSocketId) {
          this.deps.io.to(room.tvSocketId).emit('tv:tts', payload);
        } else {
          this.deps.io.to(room.roomCode).emit('tv:tts', payload);
        }
      },
      emitCombatState: (room) => {
        this.deps.io
          .to(room.roomCode)
          .emit('combat:state', room.combat ? structuredClone(room.combat) : null, Date.now());
      },
      emitActionEvent: (room, event) => {
        this.deps.io.to(room.roomCode).emit('combat:action_event', event);
      },
      emitVictory: (room, summary) => {
        this.deps.io.to(room.roomCode).emit('combat:victory', summary);
      },
      emitReaction: (room, reaction) => {
        this.deps.io.to(room.roomCode).emit('tv:reaction', reaction);
      },
      toastToUid: (room, uid, message, level) => {
        for (const [socketId, mappedUid] of room.socketToUid.entries()) {
          if (mappedUid === uid) {
            this.deps.io.to(socketId).emit('room:toast', { message, level });
          }
        }
      },
      persist: async (room) => {
        await this.persistRoom(room);
      },
    };

    this.combat = new CombatController({
      emitter: this.emitter,
      rng: this.rng,
      actionDelayMs: this.deps.actionDelayMs,
      onTownBrawlEnd: (room, won) => this.handleTownBrawlEnd(room, won),
    });
    this.town = new TownController({
      emitter: this.emitter,
      ai: this.deps.ai,
      onTriggerTownBrawl: (room, reason) => this.startTownBrawl(room, reason),
    });
    this.exploration = new ExplorationController({
      ai: this.deps.ai,
      emitter: this.emitter,
      rng: this.rng,
      onStartCombat: (room, opts) => this.combat.startCombat(room, opts),
    });
  }

  async createTvRoom(tvSocketId: string): Promise<ActiveRoom> {
    let roomCode = generateRoomCode(this.rng);
    while (this.rooms.has(roomCode)) {
      roomCode = generateRoomCode(this.rng);
    }

    const room: ActiveRoom = {
      sessionId: randomUUID(),
      roomCode,
      partyId: null,
      party: null,
      hostUid: null,
      tvSocketId,
      tvConnected: true,
      tvAudioUnlocked: false,
      status: 'pairing',
      pausedFromStatus: null,
      difficulty: 'normal',
      targetDurationMinutes: 30,
      startedAtMs: null,
      elapsedSeconds: 0,
      originStory: null,
      recapText: null,
      players: new Map(),
      socketToUid: new Map(),
      lastReactionMs: new Map(),
      nextJoinOrder: 1,
      characters: {},
      dungeonGraph: null,
      currentRoomId: null,
      heroPositions: {},
      explorationVoice: createIdleVoiceState(),
      combat: null,
      town: null,
      activeDilemma: null,
      isTownBrawl: false,
      activeQuest: null,
      logEntries: [],
      pendingPerkCharacterIds: new Set(),
      pendingPerkLevels: {},
      voiceTimer: null,
      originTimer: null,
      dilemmaTimer: null,
      townDialogueTimer: null,
    };

    this.rooms.set(roomCode, room);
    await this.persistRoom(room);
    return room;
  }

  private async persistRoom(room: ActiveRoom): Promise<void> {
    const now = new Date().toISOString();
    await this.deps.store.saveSession({
      sessionId: room.sessionId,
      roomCode: room.roomCode,
      partyId: room.partyId,
      partyName: room.party?.name ?? null,
      hostUid: room.hostUid,
      tvConnected: room.tvConnected,
      status: room.status,
      pausedFromStatus: room.pausedFromStatus,
      difficulty: room.difficulty,
      targetDurationMinutes: room.targetDurationMinutes,
      elapsedSeconds: room.elapsedSeconds,
      dungeonGraph: room.dungeonGraph,
      currentRoomId: room.currentRoomId,
      heroPositions: structuredClone(room.heroPositions),
      combat: room.combat ? structuredClone(room.combat) : null,
      originStory: room.originStory,
      recapText: room.recapText,
      selectedQuestId: room.town?.selectedQuestId ?? null,
      town: room.town ? structuredClone(room.town) : null,
      pendingPerkLevels: structuredClone(room.pendingPerkLevels),
      logEntries: room.logEntries.slice(-80),
      updatedAt: now,
    });
    if (room.party) {
      room.party.updatedAt = now;
      await this.deps.store.saveParty(room.party);
    }
    for (const char of Object.values(room.characters)) {
      await this.deps.store.saveCharacter(char);
    }
  }

  private clearRoomTimers(room: ActiveRoom): void {
    if (room.voiceTimer) {
      clearTimeout(room.voiceTimer);
      room.voiceTimer = null;
    }
    if (room.originTimer) {
      clearTimeout(room.originTimer);
      room.originTimer = null;
    }
    if (room.dilemmaTimer) {
      clearTimeout(room.dilemmaTimer);
      room.dilemmaTimer = null;
    }
    if (room.townDialogueTimer) {
      clearTimeout(room.townDialogueTimer);
      room.townDialogueTimer = null;
    }
  }

  private async startTownBrawl(room: ActiveRoom, reason: string): Promise<void> {
    const tier = getPartyTier(getAveragePartyLevel(room.characters));
    const heroCount = Math.max(1, Object.keys(room.characters).length);
    const brawlGraph = createTavernBrawlRoom(tier, heroCount, this.rng, reason);
    room.dungeonGraph = brawlGraph;
    room.currentRoomId = brawlGraph.startRoomId;
    room.isTownBrawl = true;
    if (room.town) {
      room.town.activeDialogue = null;
    }
    this.emitter.appendLog(room, {
      kind: 'combat',
      speaker: 'DM',
      text: `Tables overturn across the Crimson Hearth! ${reason}`,
    });
    await this.combat.startCombat(room, { isAmbush: true, reason });
  }

  private async handleTownBrawlEnd(room: ActiveRoom, won: boolean): Promise<void> {
    if (!room.party) return;
    const tier = getPartyTier(getAveragePartyLevel(room.characters));
    const story = ensureStoryState(room.party, tier);
    const nowIso = new Date().toISOString();
    if (won) {
      const clueText = `Beaten tavern spy confessed: ${story.nemesis.name}'s scouts are hiding a cipher in the nearest vault.`;
      story.activeClues = [
        ...story.activeClues.slice(-7),
        {
          id: randomUUID(),
          text: clueText,
          advancesNemesis: true,
          source: 'brawl',
          createdAt: nowIso,
        },
      ];
      story.nemesis.trailProgress = Math.min(
        story.nemesis.trailThreshold,
        story.nemesis.trailProgress + 1,
      );
      story.chronicle = [
        ...story.chronicle.slice(-19),
        {
          id: randomUUID(),
          timestamp: nowIso,
          kind: 'brawl',
          title: 'Tavern Brawl Won',
          summary: clueText,
        },
      ];
      // Ensure Nemesis Showdown unlocks immediately on Town Board if threshold reached
      if (room.town && story.nemesis.trailProgress >= story.nemesis.trailThreshold) {
        const showdownId = `nemesis_showdown_${story.nemesis.id}`;
        if (!room.town.quests.some((q) => q.id === showdownId)) {
          const trophy = pickUniqueRelicForTier(
            tier,
            `${story.nemesis.id}:trophy`,
            story.unlockedRelics,
          );
          room.town.quests.unshift({
            id: showdownId,
            title: `Showdown: ${story.nemesis.name} ${story.nemesis.title}`,
            hook: `${story.nemesis.motive} Tracked down!`,
            biome: story.nemesis.biomeId.replace('_', ' '),
            biomeId: story.nemesis.biomeId,
            tier,
            recommendedDuration: 60,
            difficulty: room.difficulty,
            bossTeaser: `End ${story.nemesis.name}'s reign!`,
            isSpecial: true,
            isNemesisShowdown: true,
            uniqueReward: trophy,
          });
        }
      }
      this.emitter.appendLog(room, {
        kind: 'narration',
        speaker: 'DM',
        text: `Forced clue (+1 Nemesis Trail): ${clueText}`,
      });
    } else {
      story.chronicle = [
        ...story.chronicle.slice(-19),
        {
          id: randomUUID(),
          timestamp: nowIso,
          kind: 'brawl',
          title: 'Tossed from the Tavern',
          summary: 'Recovered outside at 1 HP — the Innkeeper kept your rooms warm.',
        },
      ];
    }
  }

  private async launchCampaignOrigin(room: ActiveRoom): Promise<void> {
    room.status = 'loading';
    room.dungeonGraph = null;
    room.currentRoomId = null;
    room.recapText = null;
    this.clearRoomTimers(room);
    this.emitter.broadcastHydrate(room);

    try {
      const tier = getPartyTier(getAveragePartyLevel(room.characters));
      const storyState = room.party ? ensureStoryState(room.party, tier) : null;
      const nem = storyState?.nemesis;
      const nemesisSummary = nem ? `${nem.name} ${nem.title}: ${nem.scheme}` : undefined;
      const townMission =
        'Buy supplies at the Market, question locals in the Tavern for clues and special contracts, then pick your first Quest on the Quest Board.';

      const hasPermanentOrigin = Boolean(room.party?.originStory?.trim());
      const story =
        hasPermanentOrigin && room.party
          ? room.party.originStory
          : await this.deps.ai.generateOriginStory({
              partyName: room.party?.name ?? 'Rune Masters',
              dungeonTitle: 'The Crimson Hearth Town Hub',
              arrivingAtTown: true,
              questObjective: townMission,
              dungeonLore: nem?.motive,
              partyBond: room.party?.partyBond,
              partyHook: room.party?.partyHook,
              nemesisSummary,
              difficulty: room.difficulty,
              characters: Object.values(room.characters).map((c) => ({
                name: c.name,
                raceId: c.raceId,
                classId: c.classId,
                loreTrait: c.loreTrait,
                loreHook: c.loreHook,
              })),
            });

      room.originStory = story;
      if (room.party) {
        room.party.originStory = story;
        room.party.tier = tier;
        if (storyState && !storyState.chronicle.some((e) => e.kind === 'origin')) {
          storyState.chronicle = [
            ...storyState.chronicle.slice(-19),
            {
              id: randomUUID(),
              timestamp: new Date().toISOString(),
              kind: 'origin',
              title: `${room.party.name} Formed`,
              summary: story.slice(0, 220),
            },
          ];
        }
      }

      room.status = 'origin';
      this.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: story });
      await this.exploration.speakNarration(room, story);
      await this.persistRoom(room);
      this.emitter.broadcastHydrate(room);

      room.originTimer = setTimeout(() => {
        if (room.status === 'origin' && !room.dungeonGraph) {
          void this.town.enterTown(room);
        }
      }, this.deps.originDelayMs ?? 25000);
    } catch (err) {
      console.error('[roomManager] launchCampaignOrigin failed:', err);
      await this.town.enterTown(room);
    }
  }

  private async launchDungeon(
    room: ActiveRoom,
    options?: {
      quest?: QuestOffer;
      questTitle?: string;
      questHook?: string;
      questBiome?: BiomeId;
    },
  ): Promise<{ ok: boolean; error?: string }> {
    room.status = 'loading';
    room.recapText = null;
    room.pausedFromStatus = null;
    room.activeDilemma = null;
    room.isTownBrawl = false;
    room.activeQuest = options?.quest ?? null;
    this.emitter.broadcastHydrate(room);

    try {
      const players = Array.from(room.players.values());
      const duration: SessionDurationMinutes = room.targetDurationMinutes;
      const tier = getPartyTier(getAveragePartyLevel(room.characters));
      const storyState = room.party ? ensureStoryState(room.party, tier) : null;
      const selectedQuest = options?.quest;
      const questTitle = selectedQuest?.title ?? options?.questTitle;
      const questHook = selectedQuest?.hook ?? options?.questHook;
      const questBiome = selectedQuest?.biomeId ?? options?.questBiome ?? 'sunken_crypt';

      room.dungeonGraph = generateDungeonGraph(
        duration,
        room.difficulty,
        this.rng,
        players.length,
        tier,
        questBiome,
      );
      if (questTitle) {
        room.dungeonGraph.title = questTitle;
      }

      const blueprint = await this.deps.ai.generateDungeonBlueprint({
        partyName: room.party?.name ?? 'Rune Masters',
        difficulty: room.difficulty,
        durationMinutes: duration,
        storySummary: buildCompactStorySummary(
          storyState,
          null,
          room.party?.originStory ?? room.originStory,
        ),
        selectedQuestHook: questHook,
        activeClues: storyState?.activeClues.slice(-3).map((c) => c.text),
        isNemesisShowdown: selectedQuest?.isNemesisShowdown,
        characters: Object.values(room.characters).map((c) => ({
          name: c.name,
          raceId: c.raceId,
          classId: c.classId,
        })),
        rooms: room.dungeonGraph.roomOrder.map((rid) => {
          const r = room.dungeonGraph!.rooms[rid]!;
          return {
            id: r.id,
            roomType: r.roomType,
            gridX: r.gridX,
            gridY: r.gridY,
            neighbors: r.doors.map((d) => ({
              direction: d.direction ?? 'east',
              targetRoomId: d.targetRoomId,
            })),
            ...(r.trap ? { trapName: r.trap.name } : {}),
            monsterIds: r.monsterIds,
            props: r.props.map((p) => ({ id: p.id, kind: p.kind, label: p.label })),
          };
        }),
      });
      if (blueprint) {
        room.dungeonGraph.title = questTitle ?? blueprint.title;
        room.dungeonGraph.storyline = questHook ?? blueprint.storyline;
        room.dungeonGraph.questObjective = blueprint.questObjective;
        room.dungeonGraph.dungeonLore = blueprint.dungeonLore;
        for (const br of blueprint.rooms) {
          const target = room.dungeonGraph.rooms[br.id];
          if (!target) continue;
          target.name = br.name;
          target.transitionStory = br.transitionStory;
          target.description = br.description;
          if (br.storyBeat) target.storyBeat = br.storyBeat;
          if (br.dilemma && target.roomType === 'story' && br.dilemma.choices.length >= 2) {
            target.dilemma = {
              id: `${target.id}_ai_dilemma`,
              title: br.dilemma.title,
              prompt: br.dilemma.prompt,
              choices: br.dilemma.choices,
            };
          }
          if (br.trapDescription && target.trap) target.trap.description = br.trapDescription;
          if (br.propDescriptions) {
            for (const prop of target.props) {
              const pDesc = br.propDescriptions[prop.id];
              if (pDesc) prop.description = pDesc;
            }
          }
        }
      } else {
        room.dungeonGraph.questObjective =
          questHook ??
          'Breach the deepest sanctum and defeat the ancient guardian bound to the crypt.';
        room.dungeonGraph.dungeonLore =
          'Forgotten runemasters sealed a terrible power beneath these stones. Now the seal weakens, calling your party to restore order before darkness spreads.';
      }

      room.currentRoomId = room.dungeonGraph.startRoomId;
      this.exploration.initRoomHeroPositions(room);
      room.elapsedSeconds = 0;
      room.startedAtMs = Date.now();

      const hasPermanentOrigin = Boolean(room.party?.originStory?.trim());
      let story: string;
      if (hasPermanentOrigin && room.party) {
        // Preserve permanent party origin across all subsequent dungeons!
        story = room.party.originStory;
        room.originStory = story;
        room.party.tier = tier;
      } else {
        story = await this.deps.ai.generateOriginStory({
          partyName: room.party?.name ?? 'Rune Masters',
          dungeonTitle: room.dungeonGraph.title,
          questObjective: room.dungeonGraph.questObjective,
          dungeonLore: room.dungeonGraph.dungeonLore,
          partyBond: room.party?.partyBond,
          partyHook: room.party?.partyHook,
          nemesisSummary: storyState
            ? `${storyState.nemesis.name} ${storyState.nemesis.title}: ${storyState.nemesis.scheme}`
            : undefined,
          difficulty: room.difficulty,
          characters: Object.values(room.characters).map((c) => ({
            name: c.name,
            raceId: c.raceId,
            classId: c.classId,
            loreTrait: c.loreTrait,
            loreHook: c.loreHook,
          })),
        });
        room.originStory = story;
        if (room.party) {
          room.party.originStory = story;
          room.party.tier = tier;
          if (storyState) {
            storyState.chronicle = [
              ...storyState.chronicle.slice(-19),
              {
                id: randomUUID(),
                timestamp: new Date().toISOString(),
                kind: 'origin',
                title: `${room.party.name} Formed`,
                summary: story.slice(0, 220),
              },
            ];
          }
        }
      }
      room.status = 'origin';

      this.emitter.appendLog(room, {
        kind: 'narration',
        speaker: 'DM',
        text: `${room.dungeonGraph.title} (Tier ${tier}) — ${room.dungeonGraph.dungeonLore} Quest: ${room.dungeonGraph.questObjective}`,
      });
      if (!hasPermanentOrigin) {
        this.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: story });
        await this.exploration.speakNarration(room, `${story}`);
      } else {
        const chapterIntro = `A new chapter begins: ${room.dungeonGraph.title}. ${room.dungeonGraph.questObjective}`;
        this.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: chapterIntro });
        await this.exploration.speakNarration(room, chapterIntro);
      }
      await this.persistRoom(room);
      this.emitter.broadcastHydrate(room);

      room.originTimer = setTimeout(() => {
        if (room.status === 'origin') {
          this.enterFirstRoom(room);
        }
      }, this.deps.originDelayMs ?? 25000);
      return { ok: true };
    } catch (err) {
      console.error('[roomManager] launchDungeon failed:', err);
      room.status = room.party?.townState.unlocked ? 'town' : 'lobby';
      this.emitter.broadcastHydrate(room);
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to launch dungeon.',
      };
    }
  }

  attachSocket(socket: Socket<ClientToServerEvents, ServerToClientEvents>): void {
    let joinedRoomCode: string | null = null;
    let joinedRole: 'tv' | 'player' | null = null;

    const getRoomAndUid = (roomCode: string) => {
      const room = this.rooms.get(roomCode.toUpperCase());
      if (!room) return null;
      const uid = room.socketToUid.get(socket.id);
      if (!uid) return null;
      return { room, uid };
    };

    socket.on('tv:create_room', async (cb) => {
      try {
        const room = await this.createTvRoom(socket.id);
        joinedRoomCode = room.roomCode;
        joinedRole = 'tv';
        await socket.join(room.roomCode);
        cb({ ok: true, roomCode: room.roomCode, sessionId: room.sessionId });
        socket.emit('room:hydrate', buildRoomSnapshot(room));
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : 'Failed to create room.' });
      }
    });

    socket.on('tv:audio_unlocked', ({ unlocked }) => {
      if (!joinedRoomCode || joinedRole !== 'tv') return;
      const room = this.rooms.get(joinedRoomCode);
      if (!room) return;
      room.tvAudioUnlocked = unlocked;
      this.emitter.broadcastHydrate(room);
    });

    socket.on('tv:reconnect', async ({ roomCode }, cb) => {
      const room = this.rooms.get(roomCode.toUpperCase());
      if (!room) {
        cb({ ok: false, error: 'Room not found.' });
        return;
      }
      joinedRoomCode = room.roomCode;
      joinedRole = 'tv';
      room.tvSocketId = socket.id;
      room.tvConnected = true;
      await socket.join(room.roomCode);
      const snapshot = buildRoomSnapshot(room);
      cb({ ok: true, snapshot });
      this.emitter.broadcastHydrate(room);
    });

    socket.on('player:join_room', async ({ roomCode, idToken }, cb) => {
      try {
        const room = this.rooms.get(roomCode.toUpperCase());
        if (!room) {
          cb({ ok: false, error: 'Room code not found.' });
          return;
        }
        const identity = await this.deps.auth.verifyToken(idToken);
        await this.deps.store.saveUser({
          uid: identity.uid,
          displayName: identity.displayName,
          email: identity.email,
          isGuest: identity.isGuest,
          authProvider: identity.authProvider,
          createdAt: new Date().toISOString(),
        });

        // First authenticated user to join an unclaimed TV becomes Host
        if (!room.hostUid) {
          room.hostUid = identity.uid;
        }

        const existing = room.players.get(identity.uid);
        if (existing) {
          existing.connected = true;
          existing.isHost = room.hostUid === identity.uid;
        } else if (
          room.status === 'pairing' ||
          room.status === 'lobby' ||
          room.status === 'loading' ||
          room.status === 'origin' ||
          room.status === 'town' ||
          room.status === 'exploring' ||
          room.status === 'combat' ||
          room.status === 'paused'
        ) {
          // If this player already owns a saved character in this loaded party, reattach it!
          const ownedChar = Object.values(room.characters).find(
            (c) => c.ownerUid === identity.uid,
          );
          room.players.set(identity.uid, {
            uid: identity.uid,
            displayName: identity.displayName,
            characterId: ownedChar?.id ?? null,
            characterName: ownedChar?.name ?? null,
            raceId: ownedChar?.raceId ?? null,
            classId: ownedChar?.classId ?? null,
            portraitDataUrl: ownedChar?.portraitDataUrl,
            ready: false,
            isHost: room.hostUid === identity.uid,
            connected: true,
            joinedOrder: room.nextJoinOrder++,
          });
        } else {
          cb({ ok: false, error: 'Game has already started.' });
          return;
        }

        room.socketToUid.set(socket.id, identity.uid);
        joinedRoomCode = room.roomCode;
        joinedRole = 'player';
        await socket.join(room.roomCode);
        await this.persistRoom(room);

        const snapshot = buildRoomSnapshot(room);
        cb({ ok: true, snapshot, isHost: room.hostUid === identity.uid, uid: identity.uid });
        this.emitter.broadcastHydrate(room);
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : 'Authentication failed.' });
      }
    });

    socket.on('host:configure', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      if (room.hostUid !== uid) {
        return cb({ ok: false, error: 'Only the Host can configure the session.' });
      }
      const diffCheck = DifficultySchema.safeParse(data.difficulty);
      const durCheck = SessionDurationSchema.safeParse(data.durationMinutes);
      if (!diffCheck.success || !durCheck.success) {
        return cb({ ok: false, error: 'Invalid difficulty or session duration.' });
      }

      room.difficulty = diffCheck.data as Difficulty;
      room.targetDurationMinutes = durCheck.data as SessionDurationMinutes;
      room.status = 'lobby';
      if (!room.party) {
        const partyId = randomUUID();
        room.partyId = partyId;
        room.party = {
          id: partyId,
          name: data.partyName?.trim() || 'Crypt Delvers',
          originStory: '',
          partyBond: data.partyBond ?? 'ai_surprise',
          partyHook: data.partyHook?.trim().slice(0, 160) || undefined,
          memberIds: [],
          memberUids: [uid],
          difficulty: room.difficulty,
          campaignLog: [],
          completedDungeons: 0,
          tier: 1,
          townState: { unlocked: false },
          updatedAt: new Date().toISOString(),
        };
        ensureStoryState(room.party, 1);
      } else {
        room.party.partyBond = data.partyBond ?? room.party.partyBond ?? 'ai_surprise';
        if (data.partyHook !== undefined) {
          room.party.partyHook = data.partyHook.trim().slice(0, 160) || undefined;
        }
        ensureStoryState(room.party, room.party.tier ?? 1);
      }
      const durLabel =
        room.targetDurationMinutes === 0 ? 'Multiday' : `${room.targetDurationMinutes}m`;
      this.emitter.appendLog(room, {
        kind: 'system',
        text: `Lobby open — ${durLabel} delve on ${room.difficulty.toUpperCase()} difficulty.`,
      });
      await this.persistRoom(room);
      this.emitter.broadcastHydrate(room);
      cb({ ok: true });
    });

    socket.on('host:list_saved', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      if (room.hostUid !== uid) {
        return cb({ ok: false, error: 'Only the Host can load saved campaigns.' });
      }
      try {
        const [savedParties, pausedDocs] = await Promise.all([
          this.deps.store.listPartiesByMemberUid(uid),
          this.deps.store.listPausedSessionsByHost(uid),
        ]);

        const parties: SavedPartySummary[] = [];
        for (const p of savedParties) {
          if (p.memberIds.length === 0) continue;
          const members = await this.deps.store.getCharactersByIds(p.memberIds);
          if (members.length === 0) continue;
          const avgLevel = Math.max(
            1,
            Math.round(members.reduce((sum, c) => sum + c.level, 0) / members.length),
          );
          parties.push({
            partyId: p.id,
            name: p.name,
            tier: p.tier ?? getPartyTier(avgLevel),
            averageLevel: avgLevel,
            memberCount: members.length,
            completedDungeons: p.completedDungeons ?? 0,
            updatedAt: p.updatedAt,
            difficulty: p.difficulty,
          });
        }

        const pausedSessions: PausedSessionSummary[] = pausedDocs
          .filter((s) => s.sessionId !== room.sessionId)
          .map((s) => ({
            sessionId: s.sessionId,
            roomCode: s.roomCode,
            partyId: s.partyId,
            partyName: s.partyName ?? 'Saved Party',
            dungeonTitle: s.dungeonGraph?.title ?? null,
            pausedFromStatus: s.pausedFromStatus ?? 'exploring',
            difficulty: s.difficulty,
            targetDurationMinutes: s.targetDurationMinutes,
            elapsedSeconds: s.elapsedSeconds,
            updatedAt: s.updatedAt,
          }));

        cb({ ok: true, parties, pausedSessions });
      } catch (err) {
        cb({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to list saved campaigns.',
        });
      }
    });

    socket.on('host:pause_save', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      if (room.hostUid !== uid) {
        return cb({ ok: false, error: 'Only the Host can pause and save.' });
      }
      if (room.status !== 'exploring' && room.status !== 'combat' && room.status !== 'town') {
        return cb({ ok: false, error: 'Cannot pause in the current state.' });
      }
      this.clearRoomTimers(room);
      if (room.startedAtMs !== null) {
        room.elapsedSeconds = Math.max(
          room.elapsedSeconds,
          Math.floor((Date.now() - room.startedAtMs) / 1000),
        );
        room.startedAtMs = null;
      }
      room.pausedFromStatus = room.status;
      room.status = 'paused';
      this.emitter.appendLog(room, {
        kind: 'system',
        text: 'Session paused and saved by Host. Resume anytime to pick up right where you left off!',
      });
      await this.persistRoom(room);
      this.emitter.broadcastHydrate(room);
      cb({ ok: true });
    });

    socket.on('host:resume_session', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      if (room.hostUid !== uid) {
        return cb({ ok: false, error: 'Only the Host can resume a saved game.' });
      }

      try {
        // Case A: resuming the currently paused room in-place
        if (!data.sessionId && !data.partyId && room.status === 'paused') {
          const restoreStatus = room.pausedFromStatus ?? 'exploring';
          room.pausedFromStatus = null;
          room.status = restoreStatus;
          if (restoreStatus === 'exploring' || restoreStatus === 'combat') {
            room.startedAtMs = Date.now() - room.elapsedSeconds * 1000;
          }
          const recap = await this.deps.ai.generateRecap({
            partyName: room.party?.name ?? 'Rune Masters',
            dungeonTitle: room.dungeonGraph?.title ?? null,
            currentRoomName: room.currentRoomId
              ? (room.dungeonGraph?.rooms[room.currentRoomId]?.name ?? null)
              : null,
            status: restoreStatus,
            storySummary: buildCompactStorySummary(
              room.party?.storyState,
              room.dungeonGraph,
              room.party?.originStory ?? room.originStory,
            ),
            campaignLog: room.party?.campaignLog ?? [],
            recentLog: room.logEntries.slice(-6).map((e) => e.text),
            characters: Object.values(room.characters).map((c) => ({
              name: c.name,
              level: c.level,
              classId: c.classId,
              currentHp: c.currentHp,
              maxHp: c.maxHp,
            })),
          });
          room.recapText = recap;
          this.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: recap });
          await this.exploration.speakNarration(room, recap);
          await this.persistRoom(room);
          this.emitter.broadcastHydrate(room);
          return cb({ ok: true, recapText: recap });
        }

        // Case B: loading a paused session snapshot into the current TV room
        if (data.sessionId) {
          const saved = await this.deps.store.getSession(data.sessionId);
          if (!saved || saved.status !== 'paused') {
            return cb({ ok: false, error: 'Paused session not found.' });
          }
          const party = saved.partyId ? await this.deps.store.getParty(saved.partyId) : null;
          const members = party
            ? await this.deps.store.getCharactersByIds(party.memberIds)
            : [];
          room.party = party;
          room.partyId = party?.id ?? null;
          room.characters = {};
          for (const m of members) room.characters[m.id] = m;
          room.difficulty = saved.difficulty;
          room.targetDurationMinutes = saved.targetDurationMinutes;
          room.elapsedSeconds = saved.elapsedSeconds;
          room.dungeonGraph = saved.dungeonGraph ? structuredClone(saved.dungeonGraph) : null;
          room.currentRoomId = saved.currentRoomId;
          room.heroPositions = saved.heroPositions ? structuredClone(saved.heroPositions) : {};
          room.combat = saved.combat ? structuredClone(saved.combat) : null;
          room.town = saved.town ? structuredClone(saved.town) : null;
          room.originStory = saved.originStory ?? null;
          room.pendingPerkLevels = saved.pendingPerkLevels
            ? structuredClone(saved.pendingPerkLevels)
            : {};
          room.logEntries = saved.logEntries.slice(-80);
          const restoreStatus = saved.pausedFromStatus ?? (room.town ? 'town' : 'exploring');
          room.pausedFromStatus = null;
          room.status = restoreStatus;
          if (restoreStatus === 'exploring' || restoreStatus === 'combat') {
            room.startedAtMs = Date.now() - room.elapsedSeconds * 1000;
          }

          // Reattach host's owned character if present
          const hostChar = members.find((m) => m.ownerUid === uid);
          const hostPlayer = room.players.get(uid);
          if (hostPlayer && hostChar) {
            hostPlayer.characterId = hostChar.id;
            hostPlayer.characterName = hostChar.name;
            hostPlayer.raceId = hostChar.raceId;
            hostPlayer.classId = hostChar.classId;
            hostPlayer.portraitDataUrl = hostChar.portraitDataUrl;
          }

          const recap = await this.deps.ai.generateRecap({
            partyName: room.party?.name ?? saved.partyName ?? 'Rune Masters',
            dungeonTitle: room.dungeonGraph?.title ?? null,
            currentRoomName: room.currentRoomId
              ? (room.dungeonGraph?.rooms[room.currentRoomId]?.name ?? null)
              : null,
            status: restoreStatus,
            storySummary: buildCompactStorySummary(
              room.party?.storyState,
              room.dungeonGraph,
              room.party?.originStory ?? room.originStory,
            ),
            campaignLog: room.party?.campaignLog ?? [],
            recentLog: room.logEntries.slice(-6).map((e) => e.text),
            characters: Object.values(room.characters).map((c) => ({
              name: c.name,
              level: c.level,
              classId: c.classId,
              currentHp: c.currentHp,
              maxHp: c.maxHp,
            })),
          });
          room.recapText = recap;
          this.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: recap });
          await this.exploration.speakNarration(room, recap);
          await this.persistRoom(room);
          this.emitter.broadcastHydrate(room);
          return cb({ ok: true, recapText: recap });
        }

        // Case C: resuming a saved multi-dungeon party directly in Town Hub
        if (data.partyId) {
          const party = await this.deps.store.getParty(data.partyId);
          if (!party) return cb({ ok: false, error: 'Saved party not found.' });
          const members = await this.deps.store.getCharactersByIds(party.memberIds);
          room.party = party;
          room.partyId = party.id;
          room.difficulty = party.difficulty;
          room.characters = {};
          for (const m of members) room.characters[m.id] = m;

          const hostChar = members.find((m) => m.ownerUid === uid);
          const hostPlayer = room.players.get(uid);
          if (hostPlayer && hostChar) {
            hostPlayer.characterId = hostChar.id;
            hostPlayer.characterName = hostChar.name;
            hostPlayer.raceId = hostChar.raceId;
            hostPlayer.classId = hostChar.classId;
            hostPlayer.portraitDataUrl = hostChar.portraitDataUrl;
          }

          await this.town.enterTown(room, { silent: true });
          const recap = await this.deps.ai.generateRecap({
            partyName: party.name,
            status: 'town',
            storySummary: buildCompactStorySummary(party.storyState, null, party.originStory),
            campaignLog: party.campaignLog,
            recentLog: room.logEntries.slice(-6).map((e) => e.text),
            characters: members.map((c) => ({
              name: c.name,
              level: c.level,
              classId: c.classId,
              currentHp: c.currentHp,
              maxHp: c.maxHp,
            })),
          });
          room.recapText = recap;
          this.emitter.appendLog(room, { kind: 'narration', speaker: 'DM', text: recap });
          await this.exploration.speakNarration(room, recap);
          await this.persistRoom(room);
          this.emitter.broadcastHydrate(room);
          return cb({ ok: true, recapText: recap });
        }

        return cb({ ok: false, error: 'No session or party specified to resume.' });
      } catch (err) {
        return cb({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to resume session.',
        });
      }
    });

    socket.on('lobby:generate_portrait', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const raceOk = RaceIdSchema.safeParse(data.raceId);
      const classOk = ClassIdSchema.safeParse(data.classId);
      if (!raceOk.success || !classOk.success) {
        return cb({ ok: false, error: 'Invalid race or class.' });
      }
      try {
        const result = await this.deps.ai.generateCharacterPortrait({
          name: data.name.trim() || 'Adventurer',
          raceId: raceOk.data,
          classId: classOk.data,
          appearance: data.appearance.trim(),
        });
        cb({
          ok: true,
          portraitDataUrl: result.portraitDataUrl,
          isFallback: result.isFallback,
          warning: result.isFallback ? result.reason : undefined,
        });
      } catch (err) {
        cb({
          ok: false,
          error: err instanceof Error ? err.message : 'Portrait generation failed.',
        });
      }
    });

    socket.on('lobby:save_character', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      const raceOk = RaceIdSchema.safeParse(data.raceId);
      const classOk = ClassIdSchema.safeParse(data.classId);
      const name = data.name.trim();
      if (!raceOk.success || !classOk.success || !name) {
        return cb({ ok: false, error: 'Invalid character name, race, or class.' });
      }
      const player = room.players.get(uid);
      if (!player) return cb({ ok: false, error: 'Player not in lobby.' });

      const charId = player.characterId ?? randomUUID();
      const prevChar = room.characters[charId];
      const existingPartyHeroes = Object.values(room.characters).filter((c) => c.id !== charId);
      const partyAvgLevel =
        existingPartyHeroes.length > 0 ? getAveragePartyLevel(Object.fromEntries(existingPartyHeroes.map((c) => [c.id, c]))) : 1;

      let character;
      if (!prevChar && partyAvgLevel > 1) {
        // Friend drop-in matches party's current level with tier-matched starter gear & queued perks!
        const matched = createCharacterAtLevel({
          id: charId,
          ownerUid: uid,
          name,
          raceId: raceOk.data,
          classId: classOk.data,
          targetLevel: partyAvgLevel,
          partyId: room.partyId,
          appearance: data.appearance,
          portraitDataUrl: data.portraitDataUrl,
        });
        character = matched.character;
        character.loreTrait = data.loreTrait;
        character.loreHook = data.loreHook?.trim().slice(0, 120) || undefined;
        if (matched.pendingPerkLevels.length > 0) {
          room.pendingPerkLevels[charId] = matched.pendingPerkLevels;
          room.pendingPerkCharacterIds.add(charId);
        }
        this.emitter.appendLog(room, {
          kind: 'system',
          speaker: character.name,
          text: `Drops in at Party Level ${character.level} with Tier ${getPartyTier(character.level)} gear!`,
        });
      } else {
        // Duplicates of classId are explicitly allowed!
        character = createStarterCharacter({
          id: charId,
          ownerUid: uid,
          name,
          raceId: raceOk.data,
          classId: classOk.data,
          partyId: room.partyId,
          startingGold: prevChar ? prevChar.gold : this.rng.int(25, 55),
          appearance: data.appearance ?? prevChar?.appearance,
          portraitDataUrl: data.portraitDataUrl ?? prevChar?.portraitDataUrl,
          loreTrait: data.loreTrait ?? prevChar?.loreTrait,
          loreHook: data.loreHook ?? prevChar?.loreHook,
        });
      }
      room.characters[charId] = character;
      if (room.party) {
        if (!room.party.memberIds.includes(charId)) {
          room.party.memberIds.push(charId);
        }
        const memberUids = room.party.memberUids ?? [];
        if (!memberUids.includes(uid)) {
          memberUids.push(uid);
          room.party.memberUids = memberUids;
        }
      }
      if (room.status === 'town') {
        this.town.refreshMarketForCharacter(room, character);
      } else if (room.status === 'exploring' && !room.heroPositions[charId]) {
        room.heroPositions[charId] = this.findOpenExplorationTile(room);
      } else if (room.status === 'combat' && room.combat) {
        this.combat.addDropInHero(room, character);
      }
      player.characterId = charId;
      player.characterName = character.name;
      player.raceId = character.raceId;
      player.classId = character.classId;
      player.portraitDataUrl = character.portraitDataUrl;
      player.ready = false;

      await this.persistRoom(room);
      this.emitter.broadcastHydrate(room);
      cb({ ok: true, character });
    });

    socket.on('lobby:set_ready', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      const player = room.players.get(uid);
      if (!player?.characterId) {
        return cb({ ok: false, error: 'Create your character before readying up.' });
      }
      if (data.ready && (room.pendingPerkLevels[player.characterId]?.length ?? 0) > 0) {
        return cb({ ok: false, error: 'Select all pending perks before readying up.' });
      }
      player.ready = data.ready;
      this.emitter.broadcastHydrate(room);
      cb({ ok: true });
    });

    socket.on('lobby:select_perk', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.combat.selectPerk(ctx.room, ctx.uid, data.perkId));
    });

    socket.on('host:start_game', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      if (room.hostUid !== uid) {
        return cb({ ok: false, error: 'Only the Host can start the game.' });
      }
      const players = Array.from(room.players.values());
      if (players.length === 0 || !players.every((p) => p.ready && p.characterId)) {
        return cb({ ok: false, error: 'All joined players must create a hero and mark Ready.' });
      }
      if (room.status !== 'lobby') {
        return cb({ ok: false, error: 'Adventure is already starting or in progress.' });
      }
      await this.launchCampaignOrigin(room);
      cb({ ok: true });
    });

    socket.on('host:kick_player', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      if (room.hostUid !== uid) {
        return cb({ ok: false, error: 'Only the Host can kick players.' });
      }
      if (data.targetUid === uid) {
        return cb({ ok: false, error: 'Host cannot kick themselves.' });
      }
      const target = room.players.get(data.targetUid);
      if (!target) {
        return cb({ ok: false, error: 'Player not found.' });
      }

      const targetName = target.characterName ?? target.displayName;
      room.players.delete(data.targetUid);

      if (target.characterId) {
        const cid = target.characterId;
        if (room.combat) {
          await this.combat.removeHeroUnit(room, cid);
        }
        if (
          room.explorationVoice.lead?.characterId === cid ||
          room.explorationVoice.reactorCharacterId === cid
        ) {
          if (room.voiceTimer) {
            clearTimeout(room.voiceTimer);
            room.voiceTimer = null;
          }
          room.explorationVoice = createIdleVoiceState();
          this.emitter.emitVoiceState(room);
        }
        delete room.characters[cid];
        delete room.heroPositions[cid];
        delete room.pendingPerkLevels[cid];
        room.pendingPerkCharacterIds.delete(cid);
        if (room.town) {
          delete room.town.marketByCharacterId[cid];
        }
        if (room.party) {
          room.party.memberIds = room.party.memberIds.filter((id) => id !== cid);
          room.party.memberUids = (room.party.memberUids ?? []).filter(
            (u) => u !== data.targetUid,
          );
        }
      } else if (room.party) {
        room.party.memberUids = (room.party.memberUids ?? []).filter(
          (u) => u !== data.targetUid,
        );
      }

      const kickedSnapshot = buildRoomSnapshot(room);
      this.emitter.toastToUid(
        room,
        data.targetUid,
        'You were removed from the party by the Host.',
        'warn',
      );
      for (const [sockId, mappedUid] of Array.from(room.socketToUid.entries())) {
        if (mappedUid === data.targetUid) {
          const targetSock = this.deps.io.sockets.sockets.get(sockId);
          targetSock?.emit('room:hydrate', kickedSnapshot);
          void targetSock?.leave(room.roomCode);
          room.socketToUid.delete(sockId);
        }
      }

      this.emitter.appendLog(room, {
        kind: 'system',
        text: `${targetName} was removed from the party by the Host.`,
      });
      await this.persistRoom(room);
      this.emitter.broadcastHydrate(room);
      cb({ ok: true });
    });

    socket.on('host:begin_exploration', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      if (ctx.room.hostUid !== ctx.uid) {
        return cb({ ok: false, error: 'Only the Host can begin exploration.' });
      }
      if (ctx.room.status !== 'origin') {
        return cb({ ok: false, error: 'Not in opening story phase.' });
      }
      if (ctx.room.originTimer) {
        clearTimeout(ctx.room.originTimer);
        ctx.room.originTimer = null;
      }
      if (!ctx.room.dungeonGraph) {
        await this.town.enterTown(ctx.room);
      } else {
        this.enterFirstRoom(ctx.room);
      }
      cb({ ok: true });
    });

    socket.on('host:session_action', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      if (room.hostUid !== uid) {
        return cb({ ok: false, error: 'Only the Host can control the session.' });
      }
      if (room.status !== 'victory' && room.status !== 'wipe') {
        return cb({ ok: false, error: 'Session is not finished yet.' });
      }

      if (data.action === 'visit_town') {
        if (room.status !== 'victory') {
          return cb({ ok: false, error: 'Town Hub unlocks after conquering the dungeon.' });
        }
        if (room.party) {
          const title = room.dungeonGraph?.title ?? 'the dungeon';
          const tier = getPartyTier(getAveragePartyLevel(room.characters));
          const story = ensureStoryState(room.party, tier);
          const nowIso = new Date().toISOString();
          room.party.completedDungeons = (room.party.completedDungeons ?? 0) + 1;
          room.party.campaignLog.push(
            `Conquered ${title} (${room.difficulty.toUpperCase()})`,
          );
          story.chronicle = [
            ...story.chronicle.slice(-19),
            {
              id: randomUUID(),
              timestamp: nowIso,
              kind: 'boss',
              title: `Conquered ${title}`,
              summary: `Cleared on ${room.difficulty.toUpperCase()} difficulty (Tier ${tier}).`,
            },
          ];

          if (room.activeQuest?.uniqueReward) {
            const relic = room.activeQuest.uniqueReward;
            const equipKey = `equip:${relic.equipmentId}`;
            for (const c of Object.values(room.characters)) {
              c.inventory = addItemToInventory(c.inventory, equipKey, 1);
            }
            if (!story.unlockedRelics.includes(relic.equipmentId)) {
              story.unlockedRelics.push(relic.equipmentId);
            }
            story.specialQuests = story.specialQuests.filter(
              (sq) => sq.id !== room.activeQuest!.id,
            );
            story.chronicle = [
              ...story.chronicle.slice(-19),
              {
                id: randomUUID(),
                timestamp: nowIso,
                kind: 'quest',
                title: `Relic Claimed: ${relic.name}`,
                summary: `Every hero received ${relic.name} for conquering ${title}.`,
              },
            ];
            this.emitter.appendLog(room, {
              kind: 'loot',
              speaker: 'DM',
              text: `Unique Relic awarded to every hero: ${relic.name}!`,
            });
          }

          if (room.activeQuest?.isNemesisShowdown) {
            const fallenName = `${story.nemesis.name} ${story.nemesis.title}`;
            const nextArc = story.nemesis.arcNumber + 1;
            const defeatedCount = story.nemesis.defeatedCount + 1;
            const nextTier = Math.min(4, Math.max(tier, story.nemesis.tier + 1)) as 1 | 2 | 3 | 4;
            story.nemesis = createInitialNemesis(
              nextTier,
              room.party.id,
              nextArc,
              defeatedCount,
            );
            story.chronicle = [
              ...story.chronicle.slice(-19),
              {
                id: randomUUID(),
                timestamp: nowIso,
                kind: 'nemesis',
                title: `Nemesis Defeated: ${fallenName}`,
                summary: `A new threat rises: ${story.nemesis.name} ${story.nemesis.title}.`,
              },
            ];
            this.emitter.appendLog(room, {
              kind: 'narration',
              speaker: 'DM',
              text: `${fallenName} is defeated! Yet whispers warn of a new foe rising: ${story.nemesis.name} ${story.nemesis.title}.`,
            });
          } else {
            story.nemesis.trailProgress = Math.min(
              story.nemesis.trailThreshold,
              story.nemesis.trailProgress + 1,
            );
          }

          room.activeQuest = null;
          room.party.townState.unlocked = true;
        }
        await this.town.enterTown(room);
        return cb({ ok: true });
      }

      if (data.action === 'end') {
        room.combat = null;
        room.status = 'ended';
        this.emitter.appendLog(room, {
          kind: 'system',
          text: 'Session ended by Host. Thanks for playing Rune Masters!',
        });
        await this.persistRoom(room);
        this.emitter.broadcastHydrate(room);
        return cb({ ok: true });
      }

      // Restore all heroes to full HP/MP for Retry or New Crawl (preserving levels, XP, gear, portraits!)
      for (const char of Object.values(room.characters)) {
        char.currentHp = char.maxHp;
        char.currentMp = char.maxMp;
        char.relentlessUsedInDungeon = false;
        if (!char.inventory.some((s) => s.itemId === 'minor_health_potion')) {
          for (const starter of STARTER_CONSUMABLES) {
            if (!char.inventory.some((s) => s.itemId === starter.itemId)) {
              char.inventory.push({ ...starter });
            }
          }
        }
      }
      room.combat = null;
      room.pendingPerkCharacterIds.clear();
      room.explorationVoice = createIdleVoiceState();

      if (data.action === 'retry' && room.dungeonGraph) {
        for (const r of Object.values(room.dungeonGraph.rooms)) {
          r.cleared = r.monsterIds.length === 0;
          r.inspected = false;
          r.looted = false;
          r.visited = r.id === room.dungeonGraph.startRoomId;
          if (r.trap) {
            r.trap.disarmed = false;
            r.trap.triggered = false;
          }
          if (r.roomType === 'story') {
            r.storyDiscovered = false;
          }
          for (const prop of r.props) prop.interacted = false;
        }
        room.currentRoomId = room.dungeonGraph.startRoomId;
        this.exploration.initRoomHeroPositions(room);
        room.elapsedSeconds = 0;
        room.startedAtMs = Date.now();
        room.status = 'exploring';
        this.emitter.appendLog(room, {
          kind: 'system',
          text: 'The Rune Masters regroup at the gates to retry this dungeon!',
        });
        await this.persistRoom(room);
        this.emitter.broadcastHydrate(room);
        return cb({ ok: true });
      }

      // New Crawl: keep leveled party together, let Host configure a brand-new dungeon!
      room.dungeonGraph = null;
      room.currentRoomId = null;
      room.heroPositions = {};
      room.originStory = null;
      room.elapsedSeconds = 0;
      room.startedAtMs = null;
      room.status = 'pairing';
      this.emitter.appendLog(room, {
        kind: 'system',
        text: 'Preparing a brand-new dungeon crawl with your party!',
      });
      await this.persistRoom(room);
      this.emitter.broadcastHydrate(room);
      return cb({ ok: true });
    });

    // Town Hub (Between-Dungeon Intermission)
    socket.on('town:inn_rest', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.town.innRest(ctx.room, ctx.uid));
    });
    socket.on('town:buy_item', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.town.buyItem(ctx.room, ctx.uid, data.listingId));
    });
    socket.on('town:sell_item', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.town.sellItem(ctx.room, ctx.uid, data.itemId));
    });
    socket.on('town:select_quest', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.town.selectQuest(ctx.room, ctx.uid, data));
    });
    socket.on('town:set_ready', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.town.setReady(ctx.room, ctx.uid, data.ready));
    });
    socket.on('town:embark', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(
        await this.town.embark(ctx.room, ctx.uid, (quest) =>
          this.launchDungeon(ctx.room, {
            quest,
            questTitle: quest?.title,
            questHook: quest?.hook,
            questBiome: quest?.biomeId,
          }),
        ),
      );
    });
    socket.on('town:npc_talk_start', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.town.startNpcTalk(ctx.room, ctx.uid, data.npcId));
    });
    socket.on('town:npc_talk_submit', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.town.submitNpcTalk(ctx.room, ctx.uid, data));
    });
    socket.on('town:npc_react_start', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.town.startNpcReact(ctx.room, ctx.uid));
    });
    socket.on('town:npc_react_submit', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.town.submitNpcReact(ctx.room, ctx.uid, data));
    });
    socket.on('town:npc_close', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.town.closeNpcDialogue(ctx.room));
    });

    socket.on('player:react', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      const player = room.players.get(uid);
      if (!player) return cb({ ok: false, error: 'Join the party to send reactions.' });
      const reactionDef = COUCH_REACTIONS.find((r) => r.id === data.reactionId);
      if (!reactionDef) return cb({ ok: false, error: 'Unknown reaction.' });

      const now = Date.now();
      const prev = room.lastReactionMs.get(uid) ?? 0;
      if (now - prev < 1500) {
        return cb({ ok: false, error: 'Wait a moment before reacting again.' });
      }
      room.lastReactionMs.set(uid, now);
      this.emitter.emitReaction(room, {
        id: randomUUID(),
        uid,
        speakerName: player.characterName ?? player.displayName,
        reactionId: reactionDef.id,
        emoji: reactionDef.emoji,
        label: reactionDef.label,
        timestamp: new Date(now).toISOString(),
      });
      cb({ ok: true });
    });

    // Exploration & Voice
    socket.on('explore:start_voice', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.exploration.startLeadVoice(ctx.room, ctx.uid));
    });
    socket.on('explore:cancel_voice', (data) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return;
      this.exploration.cancelLeadVoice(ctx.room, ctx.uid);
    });
    socket.on('explore:move', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.exploration.moveExploringHero(ctx.room, ctx.uid, data.to));
    });
    socket.on('explore:interact_prop', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.exploration.interactWithProp(ctx.room, ctx.uid, data.propId));
    });
    socket.on('explore:start_combat', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room } = ctx;
      if (room.status !== 'exploring' || !room.dungeonGraph || !room.currentRoomId) {
        return cb({ ok: false, error: 'Cannot start combat right now.' });
      }
      const currentRoom = room.dungeonGraph.rooms[room.currentRoomId];
      if (!currentRoom || currentRoom.cleared || currentRoom.monsterIds.length === 0) {
        return cb({ ok: false, error: 'No enemies remain in this room.' });
      }
      await this.combat.startCombat(room, {
        isAmbush: false,
        reason: 'Party engages the room guardians!',
      });
      cb({ ok: true });
    });
    socket.on('explore:cast_rune', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const { room, uid } = ctx;
      if (room.status !== 'exploring') {
        return cb({ ok: false, error: 'Can only channel recovery Runes outside combat.' });
      }
      const player = room.players.get(uid);
      const caster = player?.characterId ? room.characters[player.characterId] : undefined;
      if (!caster) return cb({ ok: false, error: 'Character not found.' });
      const ability = getAbilityDef(caster.classId, data.abilityId);
      if (!ability || ability.unlockLevel > caster.level) {
        return cb({ ok: false, error: 'Rune not unlocked.' });
      }

      if (ability.id === 'blood_tap') {
        const upgraded = caster.signatureRank >= 1;
        const hpCost = upgraded ? 4 : 5;
        const mpGain = upgraded ? 5 : 4;
        if (caster.currentHp <= hpCost) {
          return cb({ ok: false, error: 'Not enough HP to channel Blood Tap Rune.' });
        }
        caster.currentHp -= hpCost;
        const before = caster.currentMp;
        caster.currentMp = Math.min(caster.maxMp, caster.currentMp + mpGain);
        this.emitter.appendLog(room, {
          kind: 'system',
          speaker: caster.name,
          text: `Channels ${ability.name}: -${hpCost} HP, +${caster.currentMp - before} MP.`,
        });
        this.emitter.emitActionEvent(room, {
          id: randomUUID(),
          kind: 'buff',
          actorId: `hero:${caster.id}`,
          targetId: `hero:${caster.id}`,
          abilityId: ability.id,
          runeName: ability.name,
          label: `+${caster.currentMp - before} MP`,
          mpDelta: caster.currentMp - before,
          vfxKind: 'holy',
          durationMs: 850,
        });
        await this.persistRoom(room);
        this.emitter.broadcastHydrate(room);
        return cb({ ok: true });
      }

      if (ability.kind !== 'heal' || !ability.healDice) {
        return cb({ ok: false, error: 'Only healing and Blood Tap Runes can be cast while exploring.' });
      }
      if (caster.currentMp < ability.mpCost) {
        return cb({ ok: false, error: `Need ${ability.mpCost} MP to channel ${ability.name}.` });
      }
      caster.currentMp -= ability.mpCost;

      const primary =
        (data.targetCharacterId ? room.characters[data.targetCharacterId] : caster) ?? caster;
      const targets = [primary];
      if (caster.classId === 'white_wizard' && ability.twinable && data.secondaryTargetCharacterId) {
        const secondary = room.characters[data.secondaryTargetCharacterId];
        if (secondary && secondary.id !== primary.id) targets.push(secondary);
      }

      const sigBonus = caster.classId === 'white_wizard' && caster.signatureRank >= 1 ? 4 : 0;
      let totalHealed = 0;
      for (const target of targets) {
        const amount =
          this.rng.rollDice(
            ability.healDice.count,
            ability.healDice.sides,
            ability.healDice.flat ?? 0,
          ).total + sigBonus;
        const before = target.currentHp;
        target.currentHp = Math.min(target.maxHp, Math.max(0, target.currentHp) + amount);
        const healed = target.currentHp - before;
        totalHealed += healed;
        this.emitter.appendLog(room, {
          kind: 'system',
          speaker: caster.name,
          text: `Channels ${ability.name} on ${target.name} (+${healed} HP).`,
        });
      }
      this.emitter.emitActionEvent(room, {
        id: randomUUID(),
        kind: 'heal',
        actorId: `hero:${caster.id}`,
        targetId: `hero:${primary.id}`,
        abilityId: ability.id,
        runeName: ability.name,
        label: `+${totalHealed} HP`,
        heal: totalHealed,
        vfxKind: 'holy',
        durationMs: 850,
      });
      await this.persistRoom(room);
      this.emitter.broadcastHydrate(room);
      return cb({ ok: true });
    });
    socket.on('explore:submit_voice', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.exploration.submitLeadVoice(ctx.room, ctx.uid, data.audioBase64, data.mimeType));
    });
    socket.on('explore:submit_action', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.exploration.submitLeadAction(ctx.room, ctx.uid, data.source, data.text));
    });
    socket.on('explore:enter_door', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.exploration.initiateEnterDoor(ctx.room, ctx.uid, data.targetRoomId));
    });
    socket.on('explore:disarm_trap', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.exploration.disarmTrap(ctx.room, ctx.uid));
    });
    socket.on('explore:examine_lore', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.exploration.examineLore(ctx.room, ctx.uid));
    });
    socket.on('explore:dilemma_vote', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.exploration.castDilemmaVote(ctx.room, ctx.uid, data.choiceId));
    });
    socket.on('explore:react', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.exploration.claimReact(ctx.room, ctx.uid));
    });
    socket.on('explore:submit_react_voice', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(
        await this.exploration.submitReactVoice(
          ctx.room,
          ctx.uid,
          data.audioBase64,
          data.mimeType,
        ),
      );
    });
    socket.on('explore:submit_react_text', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.exploration.submitReactText(ctx.room, ctx.uid, data.text));
    });
    socket.on('explore:rest', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      await this.exploration.attemptDungeonRest(ctx.room);
      cb({ ok: true });
    });

    socket.on('explore:equip_item', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      if (ctx.room.status === 'combat') {
        return cb({ ok: false, error: 'Cannot swap gear during combat.' });
      }
      const player = ctx.room.players.get(ctx.uid);
      const char = player?.characterId ? ctx.room.characters[player.characterId] : undefined;
      if (!char) return cb({ ok: false, error: 'Character not found.' });
      const equip = EQUIPMENT_DEFS[data.equipmentId];
      if (!equip || !isEquipmentEligibleForClass(equip, char.classId)) {
        return cb({ ok: false, error: 'Equipment incompatible with class.' });
      }
      const stackKey = `equip:${data.equipmentId}`;
      const removed = removeItemFromInventory(char.inventory, stackKey, 1);
      if (!removed) return cb({ ok: false, error: 'Item not in inventory.' });
      char.inventory = removed;
      const oldId = char.equipment[equip.slot];
      if (oldId) {
        char.inventory = addItemToInventory(char.inventory, `equip:${oldId}`, 1);
      }
      char.equipment[equip.slot] = equip.id;
      const stats = computeEffectiveStats(char);
      char.maxHp = stats.maxHp;
      char.maxMp = stats.maxMp;
      char.currentHp = Math.min(char.currentHp, stats.maxHp);
      char.currentMp = Math.min(char.currentMp, stats.maxMp);
      await this.persistRoom(ctx.room);
      this.emitter.broadcastHydrate(ctx.room);
      cb({ ok: true });
    });

    socket.on('explore:unequip_item', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      if (ctx.room.status === 'combat') {
        return cb({ ok: false, error: 'Cannot unequip gear during combat.' });
      }
      if (data.slot !== 'weapon' && data.slot !== 'armor' && data.slot !== 'trinket') {
        return cb({ ok: false, error: 'Invalid equipment slot.' });
      }
      const player = ctx.room.players.get(ctx.uid);
      const char = player?.characterId ? ctx.room.characters[player.characterId] : undefined;
      if (!char) return cb({ ok: false, error: 'Character not found.' });
      const currentId = char.equipment[data.slot];
      if (!currentId) {
        return cb({ ok: false, error: 'Nothing equipped in that slot.' });
      }
      char.equipment[data.slot] = null;
      char.inventory = addItemToInventory(char.inventory, `equip:${currentId}`, 1);
      const stats = computeEffectiveStats(char);
      char.maxHp = stats.maxHp;
      char.maxMp = stats.maxMp;
      char.currentHp = Math.min(char.currentHp, stats.maxHp);
      char.currentMp = Math.min(char.currentMp, stats.maxMp);
      await this.persistRoom(ctx.room);
      this.emitter.broadcastHydrate(ctx.room);
      cb({ ok: true });
    });

    socket.on('explore:use_item', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      const player = ctx.room.players.get(ctx.uid);
      const char = player?.characterId ? ctx.room.characters[player.characterId] : undefined;
      if (!char) return cb({ ok: false, error: 'Character not found.' });
      const def = CONSUMABLE_DEFS[data.itemId];
      if (!def) return cb({ ok: false, error: 'Unknown item.' });
      const updated = removeItemFromInventory(char.inventory, data.itemId, 1);
      if (!updated) return cb({ ok: false, error: 'Out of item.' });
      char.inventory = updated;
      const target = (data.targetCharacterId ? ctx.room.characters[data.targetCharacterId] : char) ?? char;
      if (def.healHp) target.currentHp = Math.min(target.maxHp, target.currentHp + def.healHp);
      if (def.restoreMp) target.currentMp = Math.min(target.maxMp, target.currentMp + def.restoreMp);
      this.emitter.appendLog(ctx.room, {
        kind: 'system',
        speaker: char.name,
        text: `Used ${def.name} on ${target.name}.`,
      });
      await this.persistRoom(ctx.room);
      this.emitter.broadcastHydrate(ctx.room);
      cb({ ok: true });
    });

    // Turn-Based Initiative Combat
    socket.on('combat:move', (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(this.combat.moveActiveHero(ctx.room, ctx.uid, data.to));
    });
    socket.on('combat:act', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.combat.actActiveHero(ctx.room, ctx.uid, data));
    });
    socket.on('combat:end_turn', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.combat.endHeroTurn(ctx.room, ctx.uid));
    });
    socket.on('combat:select_perk', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.combat.selectPerk(ctx.room, ctx.uid, data.perkId));
    });
    socket.on('combat:continue_exploring', async (data, cb) => {
      const ctx = getRoomAndUid(data.roomCode);
      if (!ctx) return cb({ ok: false, error: 'Unauthorized.' });
      cb(await this.combat.continueExploring(ctx.room));
    });

    socket.on('disconnect', () => {
      if (!joinedRoomCode) return;
      const room = this.rooms.get(joinedRoomCode);
      if (!room) return;
      if (joinedRole === 'tv' && room.tvSocketId === socket.id) {
        room.tvConnected = false;
        this.emitter.broadcastHydrate(room);
      } else if (joinedRole === 'player') {
        const uid = room.socketToUid.get(socket.id);
        room.socketToUid.delete(socket.id);
        if (uid) {
          const stillConnected = Array.from(room.socketToUid.values()).includes(uid);
          if (!stillConnected) {
            const p = room.players.get(uid);
            if (p) {
              p.connected = false;
              if (uid === room.hostUid) {
                const nextHost = Array.from(room.players.values())
                  .filter((pl) => pl.uid !== uid && pl.connected)
                  .sort(
                    (a, b) =>
                      (a.joinedOrder ?? Number.MAX_SAFE_INTEGER) -
                      (b.joinedOrder ?? Number.MAX_SAFE_INTEGER),
                  )[0];
                if (nextHost) {
                  room.hostUid = nextHost.uid;
                  for (const pl of room.players.values()) {
                    pl.isHost = pl.uid === nextHost.uid;
                  }
                  const oldName = p.characterName ?? p.displayName;
                  const newName = nextHost.characterName ?? nextHost.displayName;
                  this.emitter.appendLog(room, {
                    kind: 'system',
                    text: `${oldName} disconnected — ${newName} is now the Host!`,
                  });
                  this.emitter.toastToUid(
                    room,
                    nextHost.uid,
                    'The previous Host disconnected. You are now the Host!',
                    'info',
                  );
                }
              }
            }
            void this.persistRoom(room);
            this.emitter.broadcastHydrate(room);
          }
        }
      }
    });
  }

  private findOpenExplorationTile(room: ActiveRoom): { x: number; y: number } {
    const currentRoom =
      room.dungeonGraph && room.currentRoomId
        ? room.dungeonGraph.rooms[room.currentRoomId]
        : undefined;
    if (!currentRoom) return { x: 2, y: 2 };

    const blocked = new Set<string>(currentRoom.obstacles.map((o) => tileKey(o.x, o.y)));
    for (const pos of Object.values(room.heroPositions)) {
      blocked.add(tileKey(pos.x, pos.y));
    }
    if (!currentRoom.cleared && currentRoom.monsterIds.length > 0) {
      for (const s of currentRoom.enemySpawns.slice(0, currentRoom.monsterIds.length)) {
        blocked.add(tileKey(s.x, s.y));
      }
    }

    const freeSpawn = currentRoom.heroSpawns.find((s) => !blocked.has(tileKey(s.x, s.y)));
    if (freeSpawn) return { x: freeSpawn.x, y: freeSpawn.y };

    for (let y = 1; y < currentRoom.height - 1; y++) {
      for (let x = 1; x < currentRoom.width - 1; x++) {
        if (!blocked.has(tileKey(x, y))) return { x, y };
      }
    }
    return { x: 2, y: 2 };
  }

  private enterFirstRoom(room: ActiveRoom): void {
    if (room.originTimer) {
      clearTimeout(room.originTimer);
      room.originTimer = null;
    }
    if (room.status !== 'origin') return;
    room.status = 'exploring';
    const entry = room.dungeonGraph?.rooms[room.currentRoomId ?? ''];
    if (entry) {
      this.emitter.appendLog(room, {
        kind: 'narration',
        speaker: 'DM',
        text: `You enter ${entry.name}. ${entry.description}`,
      });
    }
    void this.persistRoom(room);
    this.emitter.broadcastHydrate(room);
  }

  cleanup(): void {
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
    }
    this.rooms.clear();
  }
}
