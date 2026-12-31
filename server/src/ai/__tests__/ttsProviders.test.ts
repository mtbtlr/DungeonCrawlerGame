import { describe, expect, it, vi } from 'vitest';
import {
  BrowserTtsBackend,
  ElevenLabsTtsBackend,
  GcpCloudTtsBackend,
  GeminiTtsBackend,
  LocalKokoroTtsBackend,
  ResilientTtsProvider,
} from '../ttsProviders.js';

describe('Pluggable TTS Providers & ResilientTtsProvider', () => {
  it('calls LocalKokoroTtsBackend with Bearer auth and OpenAI /v1/audio/speech payload', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(Buffer.from('FAKE_MP3'), { status: 200 }),
    );
    const backend = new LocalKokoroTtsBackend({
      baseUrl: 'http://localhost:8090/tts/',
      voice: 'bm_george',
      apiKey: 'node-key',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await backend.synthesize('Enter the crypt.');
    expect(res.mimeType).toBe('audio/mpeg');
    expect(Buffer.from(res.audioBase64, 'base64').toString()).toBe('FAKE_MP3');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:8090/tts/v1/audio/speech');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer node-key');
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: 'kokoro',
      voice: 'bm_george',
      response_format: 'mp3',
    });
  });

  it('calls ElevenLabsTtsBackend, GcpCloudTtsBackend, GeminiTtsBackend, and BrowserTtsBackend', async () => {
    const elFetch = vi.fn().mockResolvedValue(new Response(Buffer.from('EL_MP3'), { status: 200 }));
    const el = new ElevenLabsTtsBackend({
      apiKey: 'el-key',
      voiceId: 'voice123',
      fetchImpl: elFetch as unknown as typeof fetch,
    });
    const elRes = await el.synthesize('Roll for initiative!');
    expect(elRes.mimeType).toBe('audio/mpeg');
    const [elUrl, elInit] = elFetch.mock.calls[0] as [string, RequestInit];
    expect(elUrl).toBe('https://api.elevenlabs.io/v1/text-to-speech/voice123');
    expect((elInit.headers as Record<string, string>)['xi-api-key']).toBe('el-key');

    const gcpFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ audioContent: 'R0NQ' }), { status: 200 }),
    );
    const gcp = new GcpCloudTtsBackend({
      voiceName: 'en-US-Chirp3-HD-Charon',
      getAccessToken: async () => 'adc-token',
      fetchImpl: gcpFetch as unknown as typeof fetch,
    });
    const gcpRes = await gcp.synthesize('Shadows stir.');
    expect(gcpRes).toEqual({ audioBase64: 'R0NQ', mimeType: 'audio/mpeg' });
    const [gcpUrl, gcpInit] = gcpFetch.mock.calls[0] as [string, RequestInit];
    expect(gcpUrl).toBe('https://texttospeech.googleapis.com/v1/text:synthesize');
    expect((gcpInit.headers as Record<string, string>).Authorization).toBe('Bearer adc-token');

    const gcpKeyFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ audioContent: 'S0VZ' }), { status: 200 }),
    );
    const gcpKey = new GcpCloudTtsBackend({
      apiKey: 'gcp-api-key',
      fetchImpl: gcpKeyFetch as unknown as typeof fetch,
    });
    await gcpKey.synthesize('Hello');
    expect((gcpKeyFetch.mock.calls[0] as [string])[0]).toContain('?key=gcp-api-key');

    const gem = new GeminiTtsBackend(async () => ({ audioBase64: 'R0VN', mimeType: 'audio/wav' }));
    expect(await gem.synthesize('Hi')).toEqual({ audioBase64: 'R0VN', mimeType: 'audio/wav' });

    const browser = new ResilientTtsProvider(new BrowserTtsBackend());
    expect(await browser.synthesize('Instant')).toEqual({ audioBase64: '', mimeType: 'audio/wav' });
  });

  it('caches clips with bounded LRU eviction, enforces fast timeout, and trips cooldown on 429', async () => {
    const synth = vi.fn().mockResolvedValue({ audioBase64: 'QUJD', mimeType: 'audio/mpeg' });
    const resilient = new ResilientTtsProvider(
      { name: 'local', synthesize: synth },
      { maxCacheEntries: 2, timeoutMs: 40, cooldownMs: 60_000 },
    );

    await resilient.synthesize('One');
    await resilient.synthesize('  One  ');
    expect(synth).toHaveBeenCalledTimes(1);

    await resilient.synthesize('Two');
    await resilient.synthesize('Three'); // Evicts 'One'
    await resilient.synthesize('One');
    expect(synth).toHaveBeenCalledTimes(4);

    // 429 trips cooldown
    const rateLimited = vi.fn().mockRejectedValue(new Error('HTTP 429 Too Many Requests'));
    const rlTts = new ResilientTtsProvider(
      { name: 'elevenlabs', synthesize: rateLimited },
      { cooldownMs: 60_000 },
    );
    await expect(rlTts.synthesize('A')).rejects.toThrow(/429/);
    await expect(rlTts.synthesize('B')).rejects.toThrow(/cooldown/i);
    expect(rateLimited).toHaveBeenCalledTimes(1);

    // Timeout
    const slowTts = new ResilientTtsProvider(
      { name: 'local', synthesize: () => new Promise(() => {}) },
      { timeoutMs: 20 },
    );
    await expect(slowTts.synthesize('Slow')).rejects.toThrow(/timed out/i);
  });
});
