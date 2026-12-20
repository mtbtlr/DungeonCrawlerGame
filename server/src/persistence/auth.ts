import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import type { UserProfile } from '@dungeon/shared';

export interface VerifiedIdentity {
  uid: string;
  displayName: string;
  email: string | null;
  isGuest: boolean;
  authProvider: UserProfile['authProvider'];
}

export interface AuthVerifier {
  verifyToken(idToken: string): Promise<VerifiedIdentity>;
}

/**
 * Verifies real Firebase ID tokens (works against both production Firebase Auth
 * and the Firebase Auth Emulator when `FIREBASE_AUTH_EMULATOR_HOST` is set).
 */
export class FirebaseAuthVerifier implements AuthVerifier {
  private readonly auth: Pick<Auth, 'verifyIdToken'>;

  constructor(auth?: Pick<Auth, 'verifyIdToken'>) {
    if (auth) {
      this.auth = auth;
    } else {
      if (getApps().length === 0) {
        initializeApp({
          projectId: process.env.GOOGLE_CLOUD_PROJECT || undefined,
        });
      }
      this.auth = getAuth();
    }
  }

  async verifyToken(idToken: string): Promise<VerifiedIdentity> {
    if (!idToken) throw new Error('Missing authentication token.');
    const decoded = await this.auth.verifyIdToken(idToken);
    const provider = decoded.firebase?.sign_in_provider ?? 'anonymous';
    const isGuest = provider === 'anonymous';
    const authProvider: UserProfile['authProvider'] =
      provider === 'google.com'
        ? 'google'
        : provider === 'password'
          ? 'password'
          : 'anonymous';
    return {
      uid: decoded.uid,
      displayName:
        (typeof decoded.name === 'string' && decoded.name.trim()) ||
        (typeof decoded.email === 'string' ? decoded.email.split('@')[0] : null) ||
        `Adventurer-${decoded.uid.slice(0, 4)}`,
      email: typeof decoded.email === 'string' ? decoded.email : null,
      isGuest,
      authProvider,
    };
  }
}

/**
 * Lightweight local-dev token format: `dev:<uid>:<displayName>[:guest|google|password]`.
 * Enabled only when `AUTH_MODE=dev` or in automated tests.
 */
export class DevAuthVerifier implements AuthVerifier {
  async verifyToken(idToken: string): Promise<VerifiedIdentity> {
    if (!idToken.startsWith('dev:')) {
      throw new Error('Invalid dev auth token format.');
    }
    const parts = idToken.split(':');
    const uid = parts[1]?.trim();
    if (!uid) throw new Error('Dev token missing uid.');
    const displayName = parts[2]?.trim() || `Hero-${uid.slice(0, 4)}`;
    const rawProvider = parts[3]?.trim();
    const isGuest = rawProvider === 'guest';
    const authProvider: UserProfile['authProvider'] =
      rawProvider === 'google'
        ? 'google'
        : rawProvider === 'password'
          ? 'password'
          : rawProvider === 'guest'
            ? 'anonymous'
            : 'dev';
    return {
      uid,
      displayName,
      email: isGuest ? null : `${uid}@local.dev`,
      isGuest,
      authProvider,
    };
  }
}
