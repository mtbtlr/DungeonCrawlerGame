import { describe, expect, it } from 'vitest';
import { DevAuthClient } from '../authClient.js';

describe('AuthClient guest and upgrade flows', () => {
  it('supports Google, Email/Password, and Quick Guest Join', async () => {
    const client = new DevAuthClient();
    const g = await client.signInGoogle();
    expect(g.isGuest).toBe(false);
    expect(g.provider).toBe('google');

    const e = await client.signInEmail('hero@example.com', 'secret123');
    expect(e.isGuest).toBe(false);
    expect(e.email).toBe('hero@example.com');

    const guest = await client.signInGuest('Aria');
    expect(guest.isGuest).toBe(true);
    expect(guest.provider).toBe('anonymous');
    expect(guest.displayName).toBe('Aria');
  });

  it('upgrades a guest session to Google or Email without changing uid', async () => {
    const client = new DevAuthClient();
    const guest = await client.signInGuest('Pip');

    const upgradedEmail = await client.upgradeGuestWithEmail(guest, 'pip@crypt.dev', 'pw1234');
    expect(upgradedEmail.uid).toBe(guest.uid);
    expect(upgradedEmail.isGuest).toBe(false);
    expect(upgradedEmail.provider).toBe('password');
    expect(upgradedEmail.email).toBe('pip@crypt.dev');

    const upgradedGoogle = await client.upgradeGuestWithGoogle(guest);
    expect(upgradedGoogle.uid).toBe(guest.uid);
    expect(upgradedGoogle.isGuest).toBe(false);
    expect(upgradedGoogle.provider).toBe('google');
  });
});
