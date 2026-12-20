import React, { useState } from 'react';
import type { AuthClientAdapter, AuthSession } from '../auth/authClient.js';

interface AuthGateProps {
  client: AuthClientAdapter;
  onAuthenticated: (session: AuthSession) => void;
  roomCodeHint?: string;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  client,
  onAuthenticated,
  roomCodeHint,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [guestName, setGuestName] = useState('');
  const [createAccount, setCreateAccount] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<AuthSession>) => {
    setError(null);
    setBusy(true);
    try {
      const session = await fn();
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="phone-shell" style={{ justifyContent: 'center' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ textAlign: 'center' }}>
          <h1 className="brand-logo" style={{ margin: 0, fontSize: '2rem' }}>Rune Masters</h1>
          <p className="muted small" style={{ margin: '6px 0 0' }}>
            {roomCodeHint
              ? `Ready to join Room ${roomCodeHint}`
              : 'Sign in or join quickly as a guest'}
          </p>
        </div>

        {client.mode === 'dev' && (
          <div className="badge gold" style={{ alignSelf: 'center' }}>
            Local Dev Auth Mode
          </div>
        )}

        <button
          className="gold"
          disabled={busy}
          onClick={() => run(() => client.signInGuest(guestName))}
        >
          Quick Guest Join
        </button>
        <input
          placeholder="Optional guest nickname"
          value={guestName}
          onChange={(e) => setGuestName(e.target.value)}
        />

        <hr style={{ borderColor: 'var(--border)', width: '100%', margin: '4px 0' }} />

        <button
          className="primary"
          disabled={busy}
          onClick={() => run(() => client.signInGoogle())}
        >
          Sign in with Google
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => client.signInEmail(email, password, createAccount));
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" disabled={busy}>
            {createAccount ? 'Create Email Account' : 'Sign in with Email'}
          </button>
          <button
            type="button"
            className="small"
            style={{ background: 'transparent', border: 'none', color: 'var(--muted)' }}
            onClick={() => setCreateAccount((v) => !v)}
          >
            {createAccount ? 'Have an account? Sign in' : 'Need an account? Register'}
          </button>
        </form>

        {error && (
          <div style={{ color: 'var(--danger)', fontSize: '0.86rem', textAlign: 'center' }}>
            {error}
          </div>
        )}
      </div>
    </div>
  );
};
