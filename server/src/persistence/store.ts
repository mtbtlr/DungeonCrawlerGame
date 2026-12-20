import type {
  CharacterDoc,
  CombatState,
  Difficulty,
  DungeonGraph,
  LogEntry,
  PartyDoc,
  SessionDurationMinutes,
  SessionStatus,
  TileCoord,
  TownState,
  UserProfile,
} from '@dungeon/shared';

export interface GameSessionDoc {
  sessionId: string;
  roomCode: string;
  partyId: string | null;
  partyName?: string | null;
  hostUid: string | null;
  tvConnected: boolean;
  status: SessionStatus;
  pausedFromStatus?: SessionStatus | null;
  difficulty: Difficulty;
  targetDurationMinutes: SessionDurationMinutes;
  elapsedSeconds: number;
  dungeonGraph: DungeonGraph | null;
  currentRoomId: string | null;
  heroPositions?: Record<string, TileCoord>;
  combat?: CombatState | null;
  originStory?: string | null;
  recapText?: string | null;
  selectedQuestId?: string | null;
  town?: TownState | null;
  pendingPerkLevels?: Record<string, number[]>;
  logEntries: LogEntry[];
  updatedAt: string;
}

export interface DataStore {
  getUser(uid: string): Promise<UserProfile | null>;
  saveUser(user: UserProfile): Promise<void>;

  getCharacter(charId: string): Promise<CharacterDoc | null>;
  saveCharacter(character: CharacterDoc): Promise<void>;
  getCharactersByIds(ids: string[]): Promise<CharacterDoc[]>;
  listCharactersByOwner(ownerUid: string): Promise<CharacterDoc[]>;

  getParty(partyId: string): Promise<PartyDoc | null>;
  saveParty(party: PartyDoc): Promise<void>;
  listPartiesByMemberUid(uid: string): Promise<PartyDoc[]>;

  getSession(sessionId: string): Promise<GameSessionDoc | null>;
  getSessionByRoomCode(roomCode: string): Promise<GameSessionDoc | null>;
  listPausedSessionsByHost(hostUid: string): Promise<GameSessionDoc[]>;
  saveSession(session: GameSessionDoc): Promise<void>;
}

export class InMemoryStore implements DataStore {
  private readonly users = new Map<string, UserProfile>();
  private readonly characters = new Map<string, CharacterDoc>();
  private readonly parties = new Map<string, PartyDoc>();
  private readonly sessions = new Map<string, GameSessionDoc>();

  async getUser(uid: string): Promise<UserProfile | null> {
    const u = this.users.get(uid);
    return u ? structuredClone(u) : null;
  }

  async saveUser(user: UserProfile): Promise<void> {
    this.users.set(user.uid, structuredClone(user));
  }

  async getCharacter(charId: string): Promise<CharacterDoc | null> {
    const c = this.characters.get(charId);
    return c ? structuredClone(c) : null;
  }

  async saveCharacter(character: CharacterDoc): Promise<void> {
    this.characters.set(character.id, structuredClone(character));
  }

  async getCharactersByIds(ids: string[]): Promise<CharacterDoc[]> {
    const out: CharacterDoc[] = [];
    for (const id of ids) {
      const c = this.characters.get(id);
      if (c) out.push(structuredClone(c));
    }
    return out;
  }

  async listCharactersByOwner(ownerUid: string): Promise<CharacterDoc[]> {
    return Array.from(this.characters.values())
      .filter((c) => c.ownerUid === ownerUid)
      .map((c) => structuredClone(c));
  }

  async getParty(partyId: string): Promise<PartyDoc | null> {
    const p = this.parties.get(partyId);
    return p ? structuredClone(p) : null;
  }

  async saveParty(party: PartyDoc): Promise<void> {
    this.parties.set(party.id, structuredClone(party));
  }

  async listPartiesByMemberUid(uid: string): Promise<PartyDoc[]> {
    return Array.from(this.parties.values())
      .filter((p) => (p.memberUids ?? []).includes(uid))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => structuredClone(p));
  }

  async getSession(sessionId: string): Promise<GameSessionDoc | null> {
    const s = this.sessions.get(sessionId);
    return s ? structuredClone(s) : null;
  }

  async getSessionByRoomCode(roomCode: string): Promise<GameSessionDoc | null> {
    const upper = roomCode.toUpperCase();
    for (const s of this.sessions.values()) {
      if (s.roomCode.toUpperCase() === upper) return structuredClone(s);
    }
    return null;
  }

  async listPausedSessionsByHost(hostUid: string): Promise<GameSessionDoc[]> {
    return Array.from(this.sessions.values())
      .filter((s) => s.hostUid === hostUid && s.status === 'paused')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((s) => structuredClone(s));
  }

  async saveSession(session: GameSessionDoc): Promise<void> {
    this.sessions.set(session.sessionId, structuredClone(session));
  }
}
