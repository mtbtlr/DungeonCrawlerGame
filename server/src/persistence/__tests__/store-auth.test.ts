import { describe, expect, it, vi } from 'vitest';
import { createStarterCharacter } from '@dungeon/shared';
import { InMemoryStore } from '../store.js';
import { FirestoreStore, type FirestoreLike } from '../firestoreStore.js';
import { DevAuthVerifier, FirebaseAuthVerifier } from '../auth.js';

function createFakeFirestore(): FirestoreLike {
  const cols = new Map<string, Map<string, Record<string, unknown>>>();
  const getCol = (name: string) => {
    let col = cols.get(name);
    if (!col) {
      col = new Map();
      cols.set(name, col);
    }
    return col;
  };
  return {
    collection(name: string) {
      const col = getCol(name);
      return {
        doc(id: string) {
          return {
            async get() {
              const data = col.get(id);
              return { exists: data !== undefined, data: () => data };
            },
            async set(data: Record<string, unknown>, options?: { merge?: boolean }) {
              if (options?.merge && col.has(id)) {
                col.set(id, { ...col.get(id)!, ...data });
              } else {
                col.set(id, { ...data });
              }
            },
          };
        },
        where(field: string, op: '==' | 'array-contains', value: string) {
          const matches = () =>
            Array.from(col.values())
              .filter((d) =>
                op === 'array-contains'
                  ? Array.isArray(d[field]) && (d[field] as unknown[]).includes(value)
                  : d[field] === value,
              )
              .map((d) => ({ data: () => d }));
          return {
            async get() {
              return { docs: matches() };
            },
            limit(n: number) {
              return {
                async get() {
                  return { docs: matches().slice(0, n) };
                },
              };
            },
          };
        },
      };
    },
  };
}

describe('Persistence stores and Auth verifiers', () => {
  it('saves and retrieves all four collections in InMemoryStore and FirestoreStore', async () => {
    for (const store of [new InMemoryStore(), new FirestoreStore(createFakeFirestore())]) {
      await store.saveUser({
        uid: 'u1',
        displayName: 'Alice',
        email: 'alice@example.com',
        isGuest: false,
        authProvider: 'google',
        createdAt: '2026-01-01T00:00:00Z',
      });
      expect((await store.getUser('u1'))?.displayName).toBe('Alice');

      const hero = createStarterCharacter({
        id: 'c1',
        ownerUid: 'u1',
        name: 'Aria',
        raceId: 'elf',
        classId: 'ranger',
      });
      await store.saveCharacter(hero);
      expect(await store.listCharactersByOwner('u1')).toHaveLength(1);
      expect((await store.getCharacter('c1'))?.level).toBe(1);

      await store.saveParty({
        id: 'p1',
        name: 'Iron Vanguard',
        originStory: 'Met at the gate.',
        memberIds: ['c1'],
        memberUids: ['u1'],
        difficulty: 'normal',
        campaignLog: ['Conquered Sunken Crypt'],
        completedDungeons: 1,
        tier: 1,
        townState: { unlocked: true },
        updatedAt: '2026-01-01T00:00:00Z',
      });
      expect((await store.getParty('p1'))?.name).toBe('Iron Vanguard');
      expect(await store.listPartiesByMemberUid('u1')).toHaveLength(1);
      expect(await store.getCharactersByIds(['c1', 'missing'])).toHaveLength(1);

      await store.saveSession({
        sessionId: 's1',
        roomCode: 'CRYPT7',
        partyId: 'p1',
        partyName: 'Iron Vanguard',
        hostUid: 'u1',
        tvConnected: true,
        status: 'paused',
        pausedFromStatus: 'exploring',
        difficulty: 'normal',
        targetDurationMinutes: 0,
        elapsedSeconds: 420,
        dungeonGraph: null,
        currentRoomId: 'room_2',
        heroPositions: { c1: { x: 3, y: 5 } },
        combat: null,
        originStory: 'Origin',
        recapText: 'Previously...',
        logEntries: [],
        updatedAt: '2026-01-01T00:00:00Z',
      });
      expect((await store.getSessionByRoomCode('crypt7'))?.sessionId).toBe('s1');
      const paused = await store.listPausedSessionsByHost('u1');
      expect(paused).toHaveLength(1);
      expect(paused[0]?.pausedFromStatus).toBe('exploring');
      expect(paused[0]?.heroPositions?.['c1']).toEqual({ x: 3, y: 5 });
    }
  });

  it('verifies dev tokens including guest mode', async () => {
    const verifier = new DevAuthVerifier();
    const host = await verifier.verifyToken('dev:u1:Alice:google');
    expect(host.uid).toBe('u1');
    expect(host.isGuest).toBe(false);
    expect(host.authProvider).toBe('google');

    const guest = await verifier.verifyToken('dev:g1:Bob:guest');
    expect(guest.isGuest).toBe(true);
    expect(guest.authProvider).toBe('anonymous');
  });

  it('maps Firebase ID token claims accurately', async () => {
    const mockAuth = {
      verifyIdToken: vi.fn().mockResolvedValue({
        uid: 'fb123',
        name: 'Jordan',
        email: 'jordan@gmail.com',
        firebase: { sign_in_provider: 'google.com' },
      }),
    };
    const verifier = new FirebaseAuthVerifier(mockAuth as never);
    const id = await verifier.verifyToken('fake-jwt');
    expect(id).toEqual({
      uid: 'fb123',
      displayName: 'Jordan',
      email: 'jordan@gmail.com',
      isGuest: false,
      authProvider: 'google',
    });
  });
});
