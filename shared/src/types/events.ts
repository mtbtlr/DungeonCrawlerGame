import type {
  ActiveDilemma,
  CampaignStoryState,
  CharacterDoc,
  ClassId,
  Difficulty,
  DungeonGraph,
  EquipmentSlot,
  HeroTraitId,
  LogEntry,
  PartyBondId,
  PausedSessionSummary,
  RaceId,
  SavedPartySummary,
  SessionDurationMinutes,
  SessionStatus,
  TileCoord,
  TownNpcAttitude,
  TownState,
} from './schema.js';
import type {
  CombatActionEvent,
  CombatState,
  CombatVictorySummary,
  PlannedActionKind,
} from './combat.js';
import type { ExplorationVoiceState, SkillCheckRollResult } from './exploration.js';

export interface LobbyPlayer {
  uid: string;
  displayName: string;
  characterId: string | null;
  characterName: string | null;
  raceId: RaceId | null;
  classId: ClassId | null;
  portraitDataUrl?: string;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  joinedOrder?: number;
}

export interface TtsPayload {
  id: string;
  text: string;
  audioBase64: string;
  mimeType: string;
}

export interface RoomSnapshot {
  sessionId: string;
  roomCode: string;
  partyId: string | null;
  hostUid: string | null;
  tvConnected: boolean;
  tvAudioUnlocked: boolean;
  status: SessionStatus;
  difficulty: Difficulty;
  targetDurationMinutes: SessionDurationMinutes;
  elapsedSeconds: number;
  bossSteeringActive: boolean;
  originStory: string | null;
  recapText: string | null;
  campaignLog: string[];
  storyState?: CampaignStoryState | null;
  activeDilemma?: ActiveDilemma | null;
  isTownBrawl?: boolean;
  partyBond?: PartyBondId | null;
  partyHook?: string | null;
  players: LobbyPlayer[];
  characters: Record<string, CharacterDoc>;
  dungeonGraph: DungeonGraph | null;
  currentRoomId: string | null;
  heroPositions: Record<string, TileCoord>;
  explorationVoice: ExplorationVoiceState;
  combat: CombatState | null;
  town: TownState | null;
  logEntries: LogEntry[];
  serverTimeMs: number;
  pendingPerkCharacterIds: string[];
  pendingPerkLevels: Record<string, number[]>;
}

export type CouchReactionId =
  | 'sword'
  | 'fire'
  | 'party'
  | 'shock'
  | 'skull'
  | 'shield';

export const COUCH_REACTIONS: ReadonlyArray<{
  id: CouchReactionId;
  emoji: string;
  label: string;
}> = [
  { id: 'sword', emoji: '⚔️', label: 'Charge!' },
  { id: 'fire', emoji: '🔥', label: 'Nice!' },
  { id: 'party', emoji: '🎉', label: 'Hype!' },
  { id: 'shock', emoji: '😱', label: 'Uh oh!' },
  { id: 'skull', emoji: '💀', label: 'RIP' },
  { id: 'shield', emoji: '🛡️', label: 'Hold!' },
];

export interface CouchReactionEvent {
  id: string;
  uid: string;
  speakerName: string;
  reactionId: CouchReactionId;
  emoji: string;
  label: string;
  timestamp: string;
}

export interface ActionAck {
  ok: boolean;
  error?: string;
}

export interface ClientToServerEvents {
  'tv:create_room': (cb: (res: ActionAck & { roomCode?: string; sessionId?: string }) => void) => void;
  'tv:audio_unlocked': (data: { unlocked: boolean }) => void;
  'tv:reconnect': (
    data: { roomCode: string },
    cb: (res: ActionAck & { snapshot?: RoomSnapshot }) => void,
  ) => void;

  'player:join_room': (
    data: { roomCode: string; idToken: string },
    cb: (res: ActionAck & { snapshot?: RoomSnapshot; isHost?: boolean; uid?: string }) => void,
  ) => void;

  'host:configure': (
    data: {
      roomCode: string;
      difficulty: Difficulty;
      durationMinutes: SessionDurationMinutes;
      partyName?: string;
      partyBond?: PartyBondId;
      partyHook?: string;
    },
    cb: (res: ActionAck) => void,
  ) => void;

  'host:list_saved': (
    data: { roomCode: string },
    cb: (
      res: ActionAck & {
        parties?: SavedPartySummary[];
        pausedSessions?: PausedSessionSummary[];
      },
    ) => void,
  ) => void;

  'host:pause_save': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;

  'host:resume_session': (
    data: { roomCode: string; sessionId?: string; partyId?: string },
    cb: (res: ActionAck & { recapText?: string | null }) => void,
  ) => void;

  'lobby:generate_portrait': (
    data: {
      roomCode: string;
      name: string;
      raceId: RaceId;
      classId: ClassId;
      appearance: string;
    },
    cb: (res: ActionAck & { portraitDataUrl?: string; isFallback?: boolean; warning?: string }) => void,
  ) => void;

  'lobby:save_character': (
    data: {
      roomCode: string;
      name: string;
      raceId: RaceId;
      classId: ClassId;
      appearance?: string;
      portraitDataUrl?: string;
      loreTrait?: HeroTraitId;
      loreHook?: string;
    },
    cb: (res: ActionAck & { character?: CharacterDoc }) => void,
  ) => void;

  'lobby:set_ready': (
    data: { roomCode: string; ready: boolean },
    cb: (res: ActionAck) => void,
  ) => void;

  'lobby:select_perk': (
    data: { roomCode: string; perkId: string },
    cb: (res: ActionAck) => void,
  ) => void;

  'host:start_game': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'host:kick_player': (
    data: { roomCode: string; targetUid: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'host:begin_exploration': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'host:session_action': (
    data: { roomCode: string; action: 'new_crawl' | 'retry' | 'end' | 'visit_town' },
    cb: (res: ActionAck) => void,
  ) => void;

  'town:inn_rest': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'town:buy_item': (
    data: { roomCode: string; listingId: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'town:sell_item': (
    data: { roomCode: string; itemId: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'town:select_quest': (
    data: {
      roomCode: string;
      questId: string;
      durationMinutes?: SessionDurationMinutes;
      difficulty?: Difficulty;
    },
    cb: (res: ActionAck) => void,
  ) => void;
  'town:set_ready': (
    data: { roomCode: string; ready: boolean },
    cb: (res: ActionAck) => void,
  ) => void;
  'town:embark': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'town:npc_talk_start': (
    data: { roomCode: string; npcId: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'town:npc_talk_submit': (
    data: {
      roomCode: string;
      npcId: string;
      text?: string;
      attitude?: TownNpcAttitude;
      audioBase64?: string;
      mimeType?: string;
    },
    cb: (res: ActionAck & { transcript?: string }) => void,
  ) => void;
  'town:npc_react_start': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'town:npc_react_submit': (
    data: {
      roomCode: string;
      text?: string;
      audioBase64?: string;
      mimeType?: string;
    },
    cb: (res: ActionAck) => void,
  ) => void;
  'town:npc_close': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;

  'explore:start_voice': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'explore:cancel_voice': (data: { roomCode: string }) => void;
  'explore:move': (
    data: { roomCode: string; to: TileCoord },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:interact_prop': (
    data: { roomCode: string; propId: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:start_combat': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'explore:cast_rune': (
    data: {
      roomCode: string;
      abilityId: string;
      targetCharacterId?: string;
      secondaryTargetCharacterId?: string;
    },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:submit_voice': (
    data: { roomCode: string; audioBase64: string; mimeType: string },
    cb: (res: ActionAck & { transcript?: string }) => void,
  ) => void;
  'explore:submit_action': (
    data: { roomCode: string; source: 'text' | 'chip'; text: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:enter_door': (
    data: { roomCode: string; targetRoomId: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:disarm_trap': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'explore:examine_lore': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'explore:dilemma_vote': (
    data: { roomCode: string; choiceId: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:react': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'explore:submit_react_voice': (
    data: { roomCode: string; audioBase64: string; mimeType: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:submit_react_text': (
    data: { roomCode: string; text: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:rest': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'explore:equip_item': (
    data: { roomCode: string; equipmentId: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:unequip_item': (
    data: { roomCode: string; slot: EquipmentSlot },
    cb: (res: ActionAck) => void,
  ) => void;
  'explore:use_item': (
    data: { roomCode: string; itemId: string; targetCharacterId?: string },
    cb: (res: ActionAck) => void,
  ) => void;

  'combat:move': (
    data: { roomCode: string; to: TileCoord },
    cb: (res: ActionAck) => void,
  ) => void;
  'combat:act': (
    data: {
      roomCode: string;
      actionKind: PlannedActionKind;
      abilityId?: string;
      itemId?: string;
      targetUnitId?: string;
      secondaryTargetUnitId?: string;
      targetTile?: TileCoord;
    },
    cb: (res: ActionAck) => void,
  ) => void;
  'combat:end_turn': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;
  'combat:select_perk': (
    data: { roomCode: string; perkId: string },
    cb: (res: ActionAck) => void,
  ) => void;
  'combat:continue_exploring': (data: { roomCode: string }, cb: (res: ActionAck) => void) => void;

  'player:react': (
    data: { roomCode: string; reactionId: CouchReactionId },
    cb: (res: ActionAck) => void,
  ) => void;
}

export interface ServerToClientEvents {
  'room:hydrate': (snapshot: RoomSnapshot) => void;
  'room:log': (entry: LogEntry) => void;
  'room:toast': (data: { message: string; level: 'info' | 'warn' | 'error' }) => void;
  'tv:tts': (payload: TtsPayload) => void;
  'tv:reaction': (reaction: CouchReactionEvent) => void;
  'explore:voice_state': (state: ExplorationVoiceState, serverTimeMs: number) => void;
  'explore:skill_check': (result: SkillCheckRollResult) => void;
  'combat:state': (combat: CombatState | null, serverTimeMs: number) => void;
  'combat:action_event': (event: CombatActionEvent) => void;
  'combat:victory': (summary: CombatVictorySummary) => void;
}
