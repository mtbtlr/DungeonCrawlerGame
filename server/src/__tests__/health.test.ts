import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { InMemoryStore } from '../persistence/store.js';
import { DevAuthVerifier } from '../persistence/auth.js';
import { MockAiDmProvider } from '../ai/mockAiProvider.js';
import { createAiDmProviderFromEnv } from '../ai/providerFactory.js';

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

  it('reports sanitized AI provider matrix without leaking API keys or bearer tokens', async () => {
    const { provider } = createAiDmProviderFromEnv({
      AI_MODE: 'local',
      TTS_PROVIDER: 'elevenlabs',
      AI_NODE_API_KEY: 'super-secret-bearer',
      ELEVENLABS_API_KEY: 'super-secret-el-key',
      GEMINI_API_KEY: 'super-secret-gemini-key',
    });
    const app = await createApp({
      store: new InMemoryStore(),
      auth: new DevAuthVerifier(),
      ai: provider,
    });
    const res = await app.fastify.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = res.body;
    expect(body).not.toContain('super-secret-bearer');
    expect(body).not.toContain('super-secret-el-key');
    expect(body).not.toContain('super-secret-gemini-key');
    const json = res.json() as { status: string; ai: Record<string, unknown> };
    expect(json.status).toBe('ok');
    expect(json.ai).toMatchObject({
      llm: 'local',
      llmFallback: 'gemini',
      tts: 'elevenlabs',
      stt: 'local',
      sttFallback: 'gemini',
      aiNodeConfigured: true,
    });
    await app.close();
  });
});
