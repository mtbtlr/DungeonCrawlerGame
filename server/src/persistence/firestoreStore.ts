import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { CharacterDoc, PartyDoc, UserProfile } from '@dungeon/shared';
import type { DataStore, GameSessionDoc } from './store.js';

export interface FirestoreLike {
  collection(name: string): {
    doc(id: string): {
      get(): Promise<{ exists: boolean; data(): unknown }>;
      set(data: Record<string, unknown>, options?: { merge?: boolean }): Promise<unknown>;
    };
    where(field: string, op: '==' | 'array-contains', value: string): {
      get(): Promise<{ docs: Array<{ data(): unknown }> }>;
      limit(n: number): {
        get(): Promise<{ docs: Array<{ data(): unknown }> }>;
      };
    };
  };
}

/**
 * Firestore repository wrapping the four forward-compatible collections:
 * `users`, `characters`, `parties`, `gameSessions`.
 */
export class FirestoreStore implements DataStore {
  constructor(private readonly db: FirestoreLike) {}

  static fromDefaultApp(): FirestoreStore {
    if (getApps().length === 0) {
      initializeApp({
        projectId: process.env.GOOGLE_CLOUD_PROJECT || undefined,
      });
    }
    const db: Firestore = getFirestore();
    return new FirestoreStore(db as unknown as FirestoreLike);
  }

  async getUser(uid: string): Promise<UserProfile | null> {
    const snap = await this.db.collection('users').doc(uid).get();
    return snap.exists ? (snap.data() as UserProfile) : null;
  }

  async saveUser(user: UserProfile): Promise<void> {
    await this.db
      .collection('users')
      .doc(user.uid)
      .set(user as unknown as Record<string, unknown>, { merge: true });
  }

  async getCharacter(charId: string): Promise<CharacterDoc | null> {
    const snap = await this.db.collection('characters').doc(charId).get();
    return snap.exists ? (snap.data() as CharacterDoc) : null;
  }

  async saveCharacter(character: CharacterDoc): Promise<void> {
    await this.db
      .collection('characters')
      .doc(character.id)
      .set(character as unknown as Record<string, unknown>, { merge: true });
  }

  async getCharactersByIds(ids: string[]): Promise<CharacterDoc[]> {
    const results = await Promise.all(ids.map((id) => this.getCharacter(id)));
    return results.filter((c): c is CharacterDoc => c !== null);
  }

  async listCharactersByOwner(ownerUid: string): Promise<CharacterDoc[]> {
    const snap = await this.db
      .collection('characters')
      .where('ownerUid', '==', ownerUid)
      .get();
    return snap.docs.map((d) => d.data() as CharacterDoc);
  }

  async getParty(partyId: string): Promise<PartyDoc | null> {
    const snap = await this.db.collection('parties').doc(partyId).get();
    return snap.exists ? (snap.data() as PartyDoc) : null;
  }

  async saveParty(party: PartyDoc): Promise<void> {
    await this.db
      .collection('parties')
      .doc(party.id)
      .set(party as unknown as Record<string, unknown>, { merge: true });
  }

  async listPartiesByMemberUid(uid: string): Promise<PartyDoc[]> {
    const snap = await this.db
      .collection('parties')
      .where('memberUids', 'array-contains', uid)
      .get();
    return snap.docs
      .map((d) => d.data() as PartyDoc)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getSession(sessionId: string): Promise<GameSessionDoc | null> {
    const snap = await this.db.collection('gameSessions').doc(sessionId).get();
    return snap.exists ? (snap.data() as GameSessionDoc) : null;
  }

  async getSessionByRoomCode(roomCode: string): Promise<GameSessionDoc | null> {
    const snap = await this.db
      .collection('gameSessions')
      .where('roomCode', '==', roomCode.toUpperCase())
      .limit(1)
      .get();
    const first = snap.docs[0];
    return first ? (first.data() as GameSessionDoc) : null;
  }

  async listPausedSessionsByHost(hostUid: string): Promise<GameSessionDoc[]> {
    const snap = await this.db
      .collection('gameSessions')
      .where('hostUid', '==', hostUid)
      .get();
    return snap.docs
      .map((d) => d.data() as GameSessionDoc)
      .filter((s) => s.status === 'paused')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveSession(session: GameSessionDoc): Promise<void> {
    await this.db
      .collection('gameSessions')
      .doc(session.sessionId)
      .set(session as unknown as Record<string, unknown>, { merge: true });
  }
}
