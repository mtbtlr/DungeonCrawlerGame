import type {
  ActiveDilemma,
  CharacterDoc,
  CombatActionEvent,
  CombatState,
  CombatVictorySummary,
  CouchReactionEvent,
  Difficulty,
  DungeonGraph,
  ExplorationVoiceState,
  LobbyPlayer,
  LogEntry,
  PartyDoc,
  QuestOffer,
  RoomSnapshot,
  SessionDurationMinutes,
  SessionStatus,
  SkillCheckRollResult,
  TileCoord,
  TownState,
  TtsPayload,
} from '@dungeon/shared';
import { shouldSteerToBoss } from '@dungeon/shared';

export interface ActiveRoom {
  sessionId: string;
  roomCode: string;
  partyId: string | null;
  party: PartyDoc | null;
  hostUid: string | null;
  tvSocketId: string | null;
  tvConnected: boolean;
  tvAudioUnlocked: boolean;
  status: SessionStatus;
  pausedFromStatus: SessionStatus | null;
  difficulty: Difficulty;
  targetDurationMinutes: SessionDurationMinutes;
  startedAtMs: number | null;
  elapsedSeconds: number;
  originStory: string | null;
  recapText: string | null;
  players: Map<string, LobbyPlayer>; // uid -> LobbyPlayer
  socketToUid: Map<string, string>; // socketId -> uid
  lastReactionMs: Map<string, number>; // uid -> epoch ms
  nextJoinOrder: number;
  characters: Record<string, CharacterDoc>; // characterId -> CharacterDoc
  dungeonGraph: DungeonGraph | null;
  currentRoomId: string | null;
  heroPositions: Record<string, TileCoord>;
  explorationVoice: ExplorationVoiceState;
  combat: CombatState | null;
  town: TownState | null;
  activeDilemma: ActiveDilemma | null;
  isTownBrawl: boolean;
  activeQuest: QuestOffer | null;
  logEntries: LogEntry[];
  pendingPerkCharacterIds: Set<string>;
  pendingPerkLevels: Record<string, number[]>;
  // Transient server timers (cleared on cleanup / phase transition)
  voiceTimer: ReturnType<typeof setTimeout> | null;
  originTimer: ReturnType<typeof setTimeout> | null;
  dilemmaTimer: ReturnType<typeof setTimeout> | null;
  townDialogueTimer: ReturnType<typeof setTimeout> | null;
}

export function createIdleVoiceState(): ExplorationVoiceState {
  return {
    phase: 'idle',
    lead: null,
    reactorCharacterId: null,
    reactorCharacterName: null,
    reactor: null,
    pendingDoorRoomId: null,
    windowExpiresAt: null,
  };
}

export function getAveragePartyLevel(characters: Record<string, CharacterDoc>): number {
  const list = Object.values(characters);
  if (list.length === 0) return 1;
  return Math.max(1, Math.round(list.reduce((sum, c) => sum + c.level, 0) / list.length));
}

export function syncPendingPerkIds(room: ActiveRoom): void {
  room.pendingPerkCharacterIds.clear();
  for (const [charId, levels] of Object.entries(room.pendingPerkLevels)) {
    if (levels.length > 0) room.pendingPerkCharacterIds.add(charId);
  }
}

export function buildRoomSnapshot(room: ActiveRoom, nowMs = Date.now()): RoomSnapshot {
  const liveElapsed =
    room.startedAtMs !== null
      ? Math.max(room.elapsedSeconds, Math.floor((nowMs - room.startedAtMs) / 1000))
      : room.elapsedSeconds;
  syncPendingPerkIds(room);
  return {
    sessionId: room.sessionId,
    roomCode: room.roomCode,
    partyId: room.partyId,
    hostUid: room.hostUid,
    tvConnected: room.tvConnected,
    tvAudioUnlocked: room.tvAudioUnlocked,
    status: room.status,
    difficulty: room.difficulty,
    targetDurationMinutes: room.targetDurationMinutes,
    elapsedSeconds: liveElapsed,
    bossSteeringActive: shouldSteerToBoss(liveElapsed, room.targetDurationMinutes),
    originStory: room.originStory,
    recapText: room.recapText,
    campaignLog: room.party?.campaignLog ? [...room.party.campaignLog] : [],
    storyState: room.party?.storyState ? structuredClone(room.party.storyState) : null,
    activeDilemma: room.activeDilemma ? structuredClone(room.activeDilemma) : null,
    isTownBrawl: room.isTownBrawl,
    partyBond: room.party?.partyBond ?? null,
    partyHook: room.party?.partyHook ?? null,
    players: Array.from(room.players.values()).map((p) => ({ ...p })),
    characters: structuredClone(room.characters),
    dungeonGraph: room.dungeonGraph ? structuredClone(room.dungeonGraph) : null,
    currentRoomId: room.currentRoomId,
    heroPositions: structuredClone(room.heroPositions),
    explorationVoice: structuredClone(room.explorationVoice),
    combat: room.combat ? structuredClone(room.combat) : null,
    town: room.town ? structuredClone(room.town) : null,
    logEntries: room.logEntries.slice(-80),
    serverTimeMs: nowMs,
    pendingPerkCharacterIds: Array.from(room.pendingPerkCharacterIds),
    pendingPerkLevels: structuredClone(room.pendingPerkLevels),
  };
}

export interface RoomEmitter {
  broadcastHydrate(room: ActiveRoom): void;
  appendLog(room: ActiveRoom, entry: Omit<LogEntry, 'id' | 'timestamp'>): LogEntry;
  emitVoiceState(room: ActiveRoom): void;
  emitSkillCheck(room: ActiveRoom, result: SkillCheckRollResult): void;
  emitTts(room: ActiveRoom, payload: TtsPayload): void;
  emitCombatState(room: ActiveRoom): void;
  emitActionEvent(room: ActiveRoom, event: CombatActionEvent): void;
  emitVictory(room: ActiveRoom, summary: CombatVictorySummary): void;
  emitReaction(room: ActiveRoom, reaction: CouchReactionEvent): void;
  toastToUid(room: ActiveRoom, uid: string, message: string, level: 'info' | 'warn' | 'error'): void;
  persist(room: ActiveRoom): Promise<void>;
}
