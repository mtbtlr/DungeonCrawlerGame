import { applicationDefault } from 'firebase-admin/app';
import type { TtsAudioResult } from './aiDmProvider.js';
import { withTimeout } from './dmPrompts.js';

export type TtsProviderKind = 'local' | 'elevenlabs' | 'gcp' | 'gemini' | 'browser';

export interface TtsBackend {
  readonly name: TtsProviderKind;
  synthesize(text: string): Promise<TtsAudioResult>;
}

export interface ResilientTtsOptions {
  timeoutMs?: number;
  cooldownMs?: number;
  maxCacheEntries?: number;
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * Shared TTS resilience wrapper:
 * - Bounded LRU audio cache (default 40 entries, keyed by trimmed text)
 * - Fast timeout (default 5s)
 * - Rate-limit / offline circuit breaker (default 60s)
 * - Throws on failure so callers fall back cleanly to TV browser `speechSynthesis`
 */
export class ResilientTtsProvider implements TtsBackend {
  readonly name: TtsProviderKind;
  private readonly timeoutMs: number;
  private readonly cooldownMs: number;
  private readonly maxCacheEntries: number;
  private readonly cache = new Map<string, TtsAudioResult>();
  private cooldownUntilMs = 0;

  constructor(
    private readonly backend: TtsBackend,
    options: ResilientTtsOptions = {},
  ) {
    this.name = backend.name;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.cooldownMs = options.cooldownMs ?? 60_000;
    this.maxCacheEntries = options.maxCacheEntries ?? 40;
  }

  async synthesize(text: string): Promise<TtsAudioResult> {
    if (this.backend.name === 'browser') {
      return this.backend.synthesize(text);
    }

    const cacheKey = text.trim();
    const cached = this.cache.get(cacheKey);
    if (cached) {
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, cached);
      return cached;
    }

    if (Date.now() < this.cooldownUntilMs) {
      throw new Error(`TTS provider "${this.backend.name}" cooldown active`);
    }

    let result: TtsAudioResult;
    try {
      result = await withTimeout(
        this.backend.synthesize(text),
        this.timeoutMs,
        `TTS provider "${this.backend.name}" timed out`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/429|rate limit|resource_exhausted|quota|econnrefused|fetch failed|network|502|503|504/i.test(msg)) {
        this.cooldownUntilMs = Date.now() + this.cooldownMs;
        console.warn(
          `[tts] provider "${this.backend.name}" tripped cooldown for ${Math.round(this.cooldownMs / 1000)}s (${msg.slice(0, 100)}).`,
        );
      }
      throw err;
    }

    this.cache.set(cacheKey, result);
    if (this.cache.size > this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    return result;
  }
}

export class BrowserTtsBackend implements TtsBackend {
  readonly name: TtsProviderKind = 'browser';
  async synthesize(): Promise<TtsAudioResult> {
    return { audioBase64: '', mimeType: 'audio/wav' };
  }
}

export class GeminiTtsBackend implements TtsBackend {
  readonly name: TtsProviderKind = 'gemini';
  constructor(private readonly synth: (text: string) => Promise<TtsAudioResult>) {}
  synthesize(text: string): Promise<TtsAudioResult> {
    return this.synth(text);
  }
}

export interface LocalKokoroTtsOptions {
  baseUrl: string;
  model?: string;
  voice?: string;
  responseFormat?: 'mp3' | 'wav';
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export class LocalKokoroTtsBackend implements TtsBackend {
  readonly name: TtsProviderKind = 'local';
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly voice: string;
  private readonly responseFormat: 'mp3' | 'wav';
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: LocalKokoroTtsOptions) {
    this.baseUrl = trimTrailingSlash(options.baseUrl);
    this.model = options.model ?? 'kokoro';
    this.voice = options.voice ?? 'bm_george';
    this.responseFormat = options.responseFormat ?? 'mp3';
    this.apiKey = options.apiKey?.trim() || undefined;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async synthesize(text: string): Promise<TtsAudioResult> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    const url = `${this.baseUrl}/v1/audio/speech`;
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: this.model,
        input: text,
        voice: this.voice,
        response_format: this.responseFormat,
      }),
    });
    if (!res.ok) {
      throw new Error(`Kokoro TTS failed: HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) throw new Error('Kokoro TTS returned empty audio');
    return {
      audioBase64: buf.toString('base64'),
      mimeType: this.responseFormat === 'wav' ? 'audio/wav' : 'audio/mpeg',
    };
  }
}

export interface ElevenLabsTtsOptions {
  apiKey: string;
  voiceId?: string;
  modelId?: string;
  fetchImpl?: typeof fetch;
}

export class ElevenLabsTtsBackend implements TtsBackend {
  readonly name: TtsProviderKind = 'elevenlabs';
  private readonly apiKey: string;
  private readonly voiceId: string;
  private readonly modelId: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ElevenLabsTtsOptions) {
    this.apiKey = options.apiKey;
    this.voiceId = options.voiceId ?? 'JBFqnCBsd6RMkjVDRZzb';
    this.modelId = options.modelId ?? 'eleven_flash_v2_5';
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async synthesize(text: string): Promise<TtsAudioResult> {
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(this.voiceId)}`;
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
        'xi-api-key': this.apiKey,
      },
      body: JSON.stringify({
        text,
        model_id: this.modelId,
      }),
    });
    if (!res.ok) {
      throw new Error(`ElevenLabs TTS failed: HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) throw new Error('ElevenLabs TTS returned empty audio');
    return {
      audioBase64: buf.toString('base64'),
      mimeType: 'audio/mpeg',
    };
  }
}

export interface GcpCloudTtsOptions {
  apiKey?: string;
  voiceName?: string;
  languageCode?: string;
  getAccessToken?: () => Promise<string>;
  fetchImpl?: typeof fetch;
}

export class GcpCloudTtsBackend implements TtsBackend {
  readonly name: TtsProviderKind = 'gcp';
  private readonly apiKey?: string;
  private readonly voiceName: string;
  private readonly languageCode: string;
  private readonly getAccessToken: () => Promise<string>;
  private readonly fetchImpl: typeof fetch;

  constructor(options: GcpCloudTtsOptions = {}) {
    this.apiKey = options.apiKey?.trim() || undefined;
    this.voiceName = options.voiceName ?? 'en-US-Chirp3-HD-Charon';
    this.languageCode = options.languageCode ?? 'en-US';
    this.getAccessToken =
      options.getAccessToken ??
      (async () => {
        const token = await applicationDefault().getAccessToken();
        return token.access_token;
      });
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async synthesize(text: string): Promise<TtsAudioResult> {
    const baseUrl = 'https://texttospeech.googleapis.com/v1/text:synthesize';
    const url = this.apiKey
      ? `${baseUrl}?key=${encodeURIComponent(this.apiKey)}`
      : baseUrl;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (!this.apiKey) {
      const accessToken = await this.getAccessToken();
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: this.languageCode, name: this.voiceName },
        audioConfig: { audioEncoding: 'MP3' },
      }),
    });
    if (!res.ok) {
      throw new Error(`GCP Cloud TTS failed: HTTP ${res.status}`);
    }
    const data = (await res.json()) as { audioContent?: string };
    if (!data.audioContent) {
      throw new Error('GCP Cloud TTS response missing audioContent');
    }
    return {
      audioBase64: data.audioContent,
      mimeType: 'audio/mpeg',
    };
  }
}
