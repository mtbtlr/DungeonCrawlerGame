import type { AiDmProvider } from './aiDmProvider.js';
import { CompositeAiDmProvider } from './compositeProvider.js';
import { withTimeout } from './dmPrompts.js';
import { GeminiAiDmProvider } from './geminiProvider.js';
import { LocalLlmProvider, type LocalLlmProtocol } from './localLlmProvider.js';
import { MockAiDmProvider } from './mockAiProvider.js';
import {
  FallbackSttProvider,
  GeminiSttProvider,
  LocalWhisperSttProvider,
  MockSttProvider,
  type SttProvider,
  type SttProviderKind,
} from './sttProviders.js';
import {
  BrowserTtsBackend,
  ElevenLabsTtsBackend,
  GcpCloudTtsBackend,
  GeminiTtsBackend,
  LocalKokoroTtsBackend,
  ResilientTtsProvider,
  type TtsBackend,
  type TtsProviderKind,
} from './ttsProviders.js';

export type AiMode = 'mock' | 'gemini' | 'local' | 'hybrid';
export type LlmProviderKind = 'mock' | 'gemini' | 'local';
export type LlmFallbackKind = 'gemini' | 'none';
export type SttFallbackKind = 'gemini' | 'none';

export interface ResolvedAiConfig {
  aiMode: AiMode;
  llm: LlmProviderKind;
  llmFallback: LlmFallbackKind;
  tts: TtsProviderKind;
  stt: SttProviderKind;
  sttFallback: SttFallbackKind;
  aiNodeConfigured: boolean;
  localLlmUrl: string;
  localLlmProtocol: LocalLlmProtocol;
  localLlmModel: string;
  localLlmNumCtx: number;
  localTtsUrl: string;
  localSttUrl: string;
  healthProbeUrl: string;
  llmTimeoutMs: number;
  narrativeTimeoutMs: number;
  blueprintTimeoutMs: number;
  llmCooldownMs: number;
  geminiTimeoutMs: number;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function parseIntEnv(val: string | undefined, fallback: number): number {
  if (!val) return fallback;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function resolveAiConfig(env: NodeJS.ProcessEnv = process.env): ResolvedAiConfig {
  const rawMode = (env.AI_MODE ?? 'mock').trim().toLowerCase();
  const aiMode: AiMode =
    rawMode === 'gemini' || rawMode === 'local' || rawMode === 'hybrid'
      ? rawMode
      : 'mock';

  const hasGeminiKey = Boolean(env.GEMINI_API_KEY?.trim());
  const defaultLlm: LlmProviderKind =
    aiMode === 'gemini' ? 'gemini' : aiMode === 'local' || aiMode === 'hybrid' ? 'local' : 'mock';
  const defaultLlmFallback: LlmFallbackKind =
    defaultLlm === 'local' && hasGeminiKey ? 'gemini' : 'none';
  const defaultTts: TtsProviderKind =
    aiMode === 'local'
      ? 'local'
      : aiMode === 'gemini' || aiMode === 'hybrid'
        ? 'gemini'
        : 'browser';
  const defaultStt: SttProviderKind =
    aiMode === 'local'
      ? 'local'
      : aiMode === 'gemini' || aiMode === 'hybrid'
        ? 'gemini'
        : 'mock';
  const defaultSttFallback: SttFallbackKind =
    defaultStt === 'local' && hasGeminiKey ? 'gemini' : 'none';

  const rawLlm = env.LLM_PROVIDER?.trim().toLowerCase();
  const llm: LlmProviderKind =
    rawLlm === 'local' || rawLlm === 'gemini' || rawLlm === 'mock' ? rawLlm : defaultLlm;

  const rawLlmFb = env.LLM_FALLBACK?.trim().toLowerCase();
  const llmFallback: LlmFallbackKind =
    rawLlmFb === 'gemini' || rawLlmFb === 'none'
      ? rawLlmFb
      : llm === 'local' && hasGeminiKey
        ? 'gemini'
        : defaultLlmFallback;

  const rawTts = env.TTS_PROVIDER?.trim().toLowerCase();
  const tts: TtsProviderKind =
    rawTts === 'local' ||
    rawTts === 'elevenlabs' ||
    rawTts === 'gcp' ||
    rawTts === 'gemini' ||
    rawTts === 'browser'
      ? rawTts
      : defaultTts;

  const rawStt = env.STT_PROVIDER?.trim().toLowerCase();
  const stt: SttProviderKind =
    rawStt === 'local' || rawStt === 'gemini' || rawStt === 'mock' ? rawStt : defaultStt;

  const rawSttFb = env.STT_FALLBACK?.trim().toLowerCase();
  const sttFallback: SttFallbackKind =
    rawSttFb === 'gemini' || rawSttFb === 'none'
      ? rawSttFb
      : stt === 'local' && hasGeminiKey
        ? 'gemini'
        : defaultSttFallback;

  const nodeBase = env.AI_NODE_URL?.trim() ? trimSlash(env.AI_NODE_URL.trim()) : '';
  const localLlmUrl = env.LOCAL_LLM_URL?.trim()
    ? trimSlash(env.LOCAL_LLM_URL.trim())
    : nodeBase
      ? `${nodeBase}/llm`
      : 'http://localhost:11434';
  const localTtsUrl = env.LOCAL_TTS_URL?.trim()
    ? trimSlash(env.LOCAL_TTS_URL.trim())
    : nodeBase
      ? `${nodeBase}/tts`
      : 'http://localhost:8880';
  const localSttUrl = env.LOCAL_STT_URL?.trim()
    ? trimSlash(env.LOCAL_STT_URL.trim())
    : nodeBase
      ? `${nodeBase}/stt`
      : 'http://localhost:8000';

  const rawProto = env.LOCAL_LLM_PROTOCOL?.trim().toLowerCase();
  const localLlmProtocol: LocalLlmProtocol = rawProto === 'openai' ? 'openai' : 'ollama';
  const localLlmModel = env.LOCAL_LLM_MODEL?.trim() || 'qwen3.5:9b';

  const aiNodeConfigured =
    llm === 'local' || tts === 'local' || stt === 'local' || Boolean(nodeBase);
  const healthProbeUrl = nodeBase ? `${nodeBase}/healthz` : `${localLlmUrl}/api/tags`;

  const isProd = (env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
  const localLlmNumCtx = parseIntEnv(env.LOCAL_LLM_NUM_CTX, 4096);
  const sharedTimeout = env.AI_TIMEOUT_MS?.trim() || undefined;
  const llmTimeoutMs = parseIntEnv(
    env.LOCAL_LLM_TIMEOUT_MS?.trim() || sharedTimeout,
    isProd ? 5000 : 15_000,
  );
  const narrativeTimeoutMs = parseIntEnv(
    env.LOCAL_NARRATIVE_TIMEOUT_MS?.trim() || env.LOCAL_LLM_TIMEOUT_MS?.trim() || sharedTimeout,
    isProd ? 10_000 : 20_000,
  );
  const blueprintTimeoutMs = parseIntEnv(
    env.LOCAL_BLUEPRINT_TIMEOUT_MS?.trim() || sharedTimeout,
    isProd ? 20_000 : 45_000,
  );
  const llmCooldownMs = parseIntEnv(env.LOCAL_LLM_COOLDOWN_MS, 30_000);
  const geminiTimeoutMs = parseIntEnv(env.GEMINI_TIMEOUT_MS?.trim() || sharedTimeout, 15_000);

  return {
    aiMode,
    llm,
    llmFallback,
    tts,
    stt,
    sttFallback,
    aiNodeConfigured,
    localLlmUrl,
    localLlmProtocol,
    localLlmModel,
    localLlmNumCtx,
    localTtsUrl,
    localSttUrl,
    healthProbeUrl,
    llmTimeoutMs,
    narrativeTimeoutMs,
    blueprintTimeoutMs,
    llmCooldownMs,
    geminiTimeoutMs,
  };
}

export function createAiDmProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): { provider: AiDmProvider; config: ResolvedAiConfig; warmup?: () => Promise<boolean> } {
  const config = resolveAiConfig(env);
  const apiKey = env.AI_NODE_API_KEY?.trim() || undefined;

  const needsGemini =
    config.llm === 'gemini' ||
    config.llmFallback === 'gemini' ||
    config.tts === 'gemini' ||
    config.stt === 'gemini' ||
    config.sttFallback === 'gemini';

  const mock = new MockAiDmProvider();
  const gemini = needsGemini
    ? new GeminiAiDmProvider({
        apiKey: env.GEMINI_API_KEY,
        timeoutMs: config.geminiTimeoutMs,
        ttsTimeoutMs: parseIntEnv(env.TTS_TIMEOUT_MS, 5000),
      })
    : null;

  const localLlm =
    config.llm === 'local'
      ? new LocalLlmProvider({
          baseUrl: config.localLlmUrl,
          protocol: config.localLlmProtocol,
          model: config.localLlmModel,
          apiKey,
          numCtx: config.localLlmNumCtx,
          interactiveTimeoutMs: config.llmTimeoutMs,
          blueprintTimeoutMs: config.blueprintTimeoutMs,
          narrativeTimeoutMs: config.narrativeTimeoutMs,
          circuitCooldownMs: config.llmCooldownMs,
          throwOnFailure: config.llmFallback === 'gemini',
        })
      : null;

  const primaryLlm =
    config.llm === 'local' && localLlm
      ? localLlm
      : config.llm === 'gemini' && gemini
        ? gemini
        : mock;

  const fallbackLlm =
    config.llmFallback === 'gemini' && config.llm !== 'gemini' && gemini
      ? gemini
      : undefined;

  let rawTtsBackend: TtsBackend;
  switch (config.tts) {
    case 'local':
      rawTtsBackend = new LocalKokoroTtsBackend({
        baseUrl: config.localTtsUrl,
        model: env.LOCAL_TTS_MODEL?.trim() || 'kokoro',
        voice: env.LOCAL_TTS_VOICE?.trim() || 'bm_george',
        responseFormat: env.LOCAL_TTS_FORMAT?.trim() === 'wav' ? 'wav' : 'mp3',
        apiKey,
      });
      break;
    case 'elevenlabs':
      rawTtsBackend = env.ELEVENLABS_API_KEY?.trim()
        ? new ElevenLabsTtsBackend({
            apiKey: env.ELEVENLABS_API_KEY.trim(),
            voiceId: env.ELEVENLABS_VOICE_ID?.trim() || undefined,
            modelId: env.ELEVENLABS_MODEL?.trim() || undefined,
          })
        : new BrowserTtsBackend();
      break;
    case 'gcp':
      rawTtsBackend = new GcpCloudTtsBackend({
        apiKey: env.GCP_TTS_API_KEY?.trim() || undefined,
        voiceName: env.GCP_TTS_VOICE?.trim() || undefined,
      });
      break;
    case 'gemini':
      rawTtsBackend = gemini
        ? new GeminiTtsBackend((t) => gemini.synthesizeSpeech(t))
        : new BrowserTtsBackend();
      break;
    case 'browser':
    default:
      rawTtsBackend = new BrowserTtsBackend();
      break;
  }

  const ttsProvider = new ResilientTtsProvider(rawTtsBackend, {
    timeoutMs: parseIntEnv(env.TTS_TIMEOUT_MS, 5000),
    cooldownMs: parseIntEnv(env.TTS_COOLDOWN_MS, 60_000),
    maxCacheEntries: parseIntEnv(env.TTS_CACHE_SIZE, 40),
  });

  const primaryStt: SttProvider =
    config.stt === 'local'
      ? new LocalWhisperSttProvider({
          baseUrl: config.localSttUrl,
          model: env.LOCAL_STT_MODEL?.trim() || 'Systran/faster-whisper-small',
          apiKey,
          timeoutMs: parseIntEnv(env.STT_TIMEOUT_MS, 8000),
        })
      : config.stt === 'gemini' && gemini
        ? new GeminiSttProvider((b64, mime) => gemini.transcribeAudio(b64, mime))
        : new MockSttProvider();

  const fallbackStt: SttProvider | undefined =
    config.sttFallback === 'gemini' && config.stt !== 'gemini' && gemini
      ? new GeminiSttProvider((b64, mime) => gemini.transcribeAudio(b64, mime))
      : undefined;

  const sttProvider = new FallbackSttProvider(primaryStt, fallbackStt);

  const checkAiNodeReachable = async (): Promise<boolean> => {
    const controller = new AbortController();
    const headers: Record<string, string> = {};
    if (apiKey && !config.healthProbeUrl.endsWith('/healthz')) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    try {
      const res = await withTimeout(
        fetch(config.healthProbeUrl, { method: 'GET', headers, signal: controller.signal }),
        1500,
        'AI Node probe timed out',
      );
      return res.ok;
    } catch {
      controller.abort();
      return false;
    }
  };

  const provider = new CompositeAiDmProvider({
    primaryLlm,
    fallbackLlm,
    portraitProvider: gemini ? (input) => gemini.generateCharacterPortrait(input) : undefined,
    ttsProvider,
    sttProvider,
    healthMeta: {
      llm: config.llm,
      llmFallback: config.llmFallback,
      tts: config.tts,
      stt: config.stt,
      sttFallback: config.sttFallback,
      aiNodeConfigured: config.aiNodeConfigured,
    },
    checkAiNodeReachable: config.aiNodeConfigured ? checkAiNodeReachable : undefined,
  });

  const warmupTimeoutMs = parseIntEnv(env.LOCAL_LLM_WARMUP_TIMEOUT_MS, 60_000);
  return {
    provider,
    config,
    warmup: localLlm ? () => localLlm.warmup(warmupTimeoutMs) : undefined,
  };
}
