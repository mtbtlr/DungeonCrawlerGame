import { initializeApp, getApps } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  type Auth,
} from 'firebase/auth';

export interface AuthSession {
  uid: string;
  displayName: string;
  email: string | null;
  isGuest: boolean;
  provider: 'google' | 'password' | 'anonymous' | 'dev';
  idToken: string;
}

export interface AuthClientAdapter {
  readonly mode: 'firebase' | 'dev';
  signInGoogle(): Promise<AuthSession>;
  signInEmail(email: string, password: string, createAccount?: boolean): Promise<AuthSession>;
  signInGuest(nickname?: string): Promise<AuthSession>;
  upgradeGuestWithGoogle(current: AuthSession): Promise<AuthSession>;
  upgradeGuestWithEmail(current: AuthSession, email: string, password: string): Promise<AuthSession>;
  signOut(): Promise<void>;
}

/** Local dev auth adapter requiring zero Firebase setup while preserving full guest/upgrade flows. */
export class DevAuthClient implements AuthClientAdapter {
  readonly mode = 'dev' as const;

  private makeToken(uid: string, name: string, provider: string): string {
    return `dev:${uid}:${name}:${provider}`;
  }

  async signInGoogle(): Promise<AuthSession> {
    const uid = `google_${Math.random().toString(36).slice(2, 8)}`;
    const displayName = 'Google Player';
    return {
      uid,
      displayName,
      email: `${uid}@local.dev`,
      isGuest: false,
      provider: 'google',
      idToken: this.makeToken(uid, displayName, 'google'),
    };
  }

  async signInEmail(email: string, _password: string): Promise<AuthSession> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Please enter a valid email address.');
    }
    const localName = cleanEmail.split('@')[0] || 'Player';
    const uid = `email_${localName.replace(/[^a-z0-9]/g, '')}`;
    return {
      uid,
      displayName: localName,
      email: cleanEmail,
      isGuest: false,
      provider: 'password',
      idToken: this.makeToken(uid, localName, 'password'),
    };
  }

  async signInGuest(nickname?: string): Promise<AuthSession> {
    const uid = `guest_${Math.random().toString(36).slice(2, 8)}`;
    const displayName = nickname?.trim() || `Guest-${uid.slice(-4)}`;
    return {
      uid,
      displayName,
      email: null,
      isGuest: true,
      provider: 'anonymous',
      idToken: this.makeToken(uid, displayName, 'guest'),
    };
  }

  async upgradeGuestWithGoogle(current: AuthSession): Promise<AuthSession> {
    if (!current.isGuest) return current;
    return {
      ...current,
      email: `${current.uid}@gmail.dev`,
      isGuest: false,
      provider: 'google',
      idToken: this.makeToken(current.uid, current.displayName, 'google'),
    };
  }

  async upgradeGuestWithEmail(
    current: AuthSession,
    email: string,
    _password: string,
  ): Promise<AuthSession> {
    if (!current.isGuest) return current;
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Please enter a valid email address.');
    }
    return {
      ...current,
      email: cleanEmail,
      isGuest: false,
      provider: 'password',
      idToken: this.makeToken(current.uid, current.displayName, 'password'),
    };
  }

  async signOut(): Promise<void> {
    // nothing to clear for dev tokens
  }
}

/** Real Firebase Web Auth client (Google, Email/Password, Anonymous Guest + Account Upgrade). */
export class FirebaseAuthClient implements AuthClientAdapter {
  readonly mode = 'firebase' as const;
  private readonly auth: Auth;

  constructor(config: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    appId: string;
  }) {
    const app = getApps().length === 0 ? initializeApp(config) : getApps()[0]!;
    this.auth = getAuth(app);
  }

  private async toSession(
    provider: AuthSession['provider'],
    isGuest: boolean,
  ): Promise<AuthSession> {
    const user = this.auth.currentUser;
    if (!user) throw new Error('Firebase user not available.');
    const idToken = await user.getIdToken(true);
    return {
      uid: user.uid,
      displayName: user.displayName || user.email?.split('@')[0] || `Hero-${user.uid.slice(0, 4)}`,
      email: user.email,
      isGuest,
      provider,
      idToken,
    };
  }

  async signInGoogle(): Promise<AuthSession> {
    await signInWithPopup(this.auth, new GoogleAuthProvider());
    return this.toSession('google', false);
  }

  async signInEmail(email: string, password: string, createAccount = false): Promise<AuthSession> {
    if (createAccount) {
      await createUserWithEmailAndPassword(this.auth, email, password);
    } else {
      await signInWithEmailAndPassword(this.auth, email, password);
    }
    return this.toSession('password', false);
  }

  async signInGuest(): Promise<AuthSession> {
    await signInAnonymously(this.auth);
    return this.toSession('anonymous', true);
  }

  async upgradeGuestWithGoogle(): Promise<AuthSession> {
    const user = this.auth.currentUser;
    if (!user) throw new Error('No guest session to upgrade.');
    await linkWithPopup(user, new GoogleAuthProvider());
    return this.toSession('google', false);
  }

  async upgradeGuestWithEmail(
    _current: AuthSession,
    email: string,
    password: string,
  ): Promise<AuthSession> {
    const user = this.auth.currentUser;
    if (!user) throw new Error('No guest session to upgrade.');
    const cred = EmailAuthProvider.credential(email, password);
    await linkWithCredential(user, cred);
    return this.toSession('password', false);
  }

  async signOut(): Promise<void> {
    await fbSignOut(this.auth);
  }
}

export function createDefaultAuthClient(): AuthClientAdapter {
  const mode = import.meta.env.VITE_AUTH_MODE;
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;

  if (mode === 'firebase' && apiKey && authDomain && projectId && appId) {
    return new FirebaseAuthClient({ apiKey, authDomain, projectId, appId });
  }
  return new DevAuthClient();
}
