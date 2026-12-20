import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryStore } from '../persistence/store.js';
import { DevAuthVerifier } from '../persistence/auth.js';
import { MockAiDmProvider } from '../ai/mockAiProvider.js';

describe('Server Health Endpoint', () => {
  it('returns 200 ok from GET /health', async () => {
    const app = await createApp({
      store: new InMemoryStore(),
      auth: new DevAuthVerifier(),
      ai: new MockAiDmProvider(),
    });
    const res = await app.fastify.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', service: 'runemasters' });
    await app.close();
  });
});
