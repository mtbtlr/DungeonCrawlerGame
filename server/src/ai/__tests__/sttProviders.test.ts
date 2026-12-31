import { describe, expect, it, vi } from 'vitest';
import {
  FallbackSttProvider,
  GeminiSttProvider,
  LocalWhisperSttProvider,
  MockSttProvider,
} from '../sttProviders.js';

describe('Pluggable STT Providers', () => {
  it('uploads multipart FormData with stripped codec mimeType and Bearer auth to Faster-Whisper', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: 'I check the statue for traps!' }), { status: 200 }),
    );
    const stt = new LocalWhisperSttProvider({
      baseUrl: 'http://localhost:8090/stt/',
      model: 'Systran/faster-whisper-small',
      apiKey: 'stt-token',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const out = await stt.transcribe(Buffer.from('AUDIO').toString('base64'), 'audio/webm;codecs=opus');
    expect(out).toBe('I check the statue for traps!');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:8090/stt/v1/audio/transcriptions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer stt-token');
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get('model')).toBe('Systran/faster-whisper-small');
    expect(form.get('language')).toBe('en');
    const file = form.get('file') as File;
    expect(file.type).toBe('audio/webm');
    expect(file.name).toBe('audio.webm');
  });

  it('falls back from local Whisper to Gemini STT cleanly and supports mock STT', async () => {
    const primary = {
      name: 'local' as const,
      transcribe: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    };
    const fallback = new GeminiSttProvider(vi.fn().mockResolvedValue('Fallback transcript!'));
    const chain = new FallbackSttProvider(primary, fallback);

    const out = await chain.transcribe('QUJD', 'audio/wav');
    expect(out).toBe('Fallback transcript!');
    expect(primary.transcribe).toHaveBeenCalledTimes(1);

    const mock = new MockSttProvider();
    expect(await mock.transcribe('', 'audio/webm')).toContain('inspect');
  });
});
