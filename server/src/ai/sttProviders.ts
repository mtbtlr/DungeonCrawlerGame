import { withTimeout } from './dmPrompts.js';

export type SttProviderKind = 'local' | 'gemini' | 'mock';

export interface SttProvider {
  readonly name: SttProviderKind;
  transcribe(audioBase64: string, mimeType: string): Promise<string>;
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function extensionForMime(cleanMime: string): string {
  if (cleanMime.includes('wav')) return 'wav';
  if (cleanMime.includes('mp4') || cleanMime.includes('m4a')) return 'mp4';
  if (cleanMime.includes('ogg')) return 'ogg';
  if (cleanMime.includes('mpeg') || cleanMime.includes('mp3')) return 'mp3';
  return 'webm';
}

export interface LocalWhisperSttOptions {
  baseUrl: string;
  model?: string;
  language?: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** OpenAI-compatible multipart STT adapter targeting `faster-whisper-server` on the AI Node. */
export class LocalWhisperSttProvider implements SttProvider {
  readonly name: SttProviderKind = 'local';
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly language: string;
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: LocalWhisperSttOptions) {
    this.baseUrl = trimTrailingSlash(options.baseUrl);
    this.model = options.model ?? 'Systran/faster-whisper-small';
    this.language = options.language ?? 'en';
    this.apiKey = options.apiKey?.trim() || undefined;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async transcribe(audioBase64: string, mimeType: string): Promise<string> {
    const cleanMime = (mimeType || 'audio/webm').split(';')[0]?.trim() || 'audio/webm';
    const ext = extensionForMime(cleanMime);
    const audioBytes = Buffer.from(audioBase64, 'base64');

    const form = new FormData();
    form.append('file', new Blob([audioBytes], { type: cleanMime }), `audio.${ext}`);
    form.append('model', this.model);
    form.append('language', this.language);

    const headers: Record<string, string> = {};
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const url = `${this.baseUrl}/v1/audio/transcriptions`;
    const res = await withTimeout(
      this.fetchImpl(url, {
        method: 'POST',
        headers,
        body: form,
      }),
      this.timeoutMs,
      'Local Whisper STT timed out',
    );
    if (!res.ok) {
      throw new Error(`Local Whisper STT failed: HTTP ${res.status}`);
    }
    const data = (await res.json()) as { text?: string };
    return data.text?.trim() || 'I inspect the room carefully.';
  }
}

export class GeminiSttProvider implements SttProvider {
  readonly name: SttProviderKind = 'gemini';
  constructor(private readonly fn: (audioBase64: string, mimeType: string) => Promise<string>) {}
  transcribe(audioBase64: string, mimeType: string): Promise<string> {
    return this.fn(audioBase64, mimeType);
  }
}

export class MockSttProvider implements SttProvider {
  readonly name: SttProviderKind = 'mock';
  async transcribe(): Promise<string> {
    return 'I inspect the room carefully for hidden traps.';
  }
}

export class FallbackSttProvider implements SttProvider {
  readonly name: SttProviderKind;
  constructor(
    private readonly primary: SttProvider,
    private readonly fallback?: SttProvider,
  ) {
    this.name = primary.name;
  }

  async transcribe(audioBase64: string, mimeType: string): Promise<string> {
    try {
      return await this.primary.transcribe(audioBase64, mimeType);
    } catch (err) {
      if (!this.fallback) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[stt] primary "${this.primary.name}" failed (${msg.slice(0, 100)}); falling back to "${this.fallback.name}".`,
      );
      return this.fallback.transcribe(audioBase64, mimeType);
    }
  }
}
