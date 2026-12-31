import { describe, expect, it, vi } from 'vitest';
import { createSeededRng, generateDungeonGraph } from '@dungeon/shared';
import { CompositeAiDmProvider } from '../compositeProvider.js';
import { createAiDmProviderFromEnv, resolveAiConfig } from '../providerFactory.js';

describe('providerFactory & CompositeAiDmProvider', () => {
  it('preserves backward-compatible AI_MODE defaults and applies per-modality overrides', () => {
    const mockCfg = resolveAiConfig({});
    expect(mockCfg).toMatchObject({
      aiMode: 'mock',
      llm: 'mock',
      llmFallback: 'none',
      tts: 'browser',
      stt: 'mock',
      sttFallback: 'none',
      aiNodeConfigured: false,
    });

    const gemCfg = resolveAiConfig({ AI_MODE: 'gemini', GEMINI_API_KEY: 'test' });
    expect(gemCfg).toMatchObject({
      aiMode: 'gemini',
      llm: 'gemini',
      tts: 'gemini',
      stt: 'gemini',
      aiNodeConfigured: false,
    });

    const localCfg = resolveAiConfig({
      AI_MODE: 'local',
      AI_NODE_URL: 'http://10.0.0.5:8090/',
      GEMINI_API_KEY: 'test',
    });
    expect(localCfg).toMatchObject({
      aiMode: 'local',
      llm: 'local',
      llmFallback: 'gemini',
      tts: 'local',
      stt: 'local',
      sttFallback: 'gemini',
      aiNodeConfigured: true,
      localLlmUrl: 'http://10.0.0.5:8090/llm',
      localTtsUrl: 'http://10.0.0.5:8090/tts',
      localSttUrl: 'http://10.0.0.5:8090/stt',
      healthProbeUrl: 'http://10.0.0.5:8090/healthz',
    });

    const overrideCfg = resolveAiConfig({
      AI_MODE: 'local',
      TTS_PROVIDER: 'elevenlabs',
      LLM_FALLBACK: 'none',
      GEMINI_API_KEY: 'test',
    });
    expect(overrideCfg.tts).toBe('elevenlabs');
    expect(overrideCfg.llmFallback).toBe('none');

    const hybridCfg = resolveAiConfig({ AI_MODE: 'hybrid', GEMINI_API_KEY: 'test' });
    expect(hybridCfg).toMatchObject({
      llm: 'local',
      llmFallback: 'gemini',
      tts: 'gemini',
      stt: 'gemini',
    });

    const { provider } = createAiDmProviderFromEnv({ AI_MODE: 'mock' });
    expect(provider.getHealthInfo).toBeDefined();
  });

  it('resolves AI timeout defaults (dev vs prod), unified AI_TIMEOUT_MS fallback, and per-task overrides', () => {
    const devDefaults = resolveAiConfig({});
    expect(devDefaults).toMatchObject({
      localLlmNumCtx: 4096,
      llmTimeoutMs: 15_000,
      narrativeTimeoutMs: 20_000,
      blueprintTimeoutMs: 45_000,
      llmCooldownMs: 30_000,
      geminiTimeoutMs: 15_000,
    });

    const prodDefaults = resolveAiConfig({ NODE_ENV: 'production' });
    expect(prodDefaults).toMatchObject({
      localLlmNumCtx: 4096,
      llmTimeoutMs: 5000,
      narrativeTimeoutMs: 10_000,
      blueprintTimeoutMs: 20_000,
      llmCooldownMs: 30_000,
      geminiTimeoutMs: 15_000,
    });

    const unified = resolveAiConfig({ AI_TIMEOUT_MS: '30000' });
    expect(unified).toMatchObject({
      llmTimeoutMs: 30_000,
      narrativeTimeoutMs: 30_000,
      blueprintTimeoutMs: 30_000,
      llmCooldownMs: 30_000,
      geminiTimeoutMs: 30_000,
    });

    const specific = resolveAiConfig({
      AI_TIMEOUT_MS: '30000',
      LOCAL_LLM_TIMEOUT_MS: '12000',
      LOCAL_NARRATIVE_TIMEOUT_MS: '18000',
      LOCAL_BLUEPRINT_TIMEOUT_MS: '45000',
      LOCAL_LLM_COOLDOWN_MS: '15000',
      GEMINI_TIMEOUT_MS: '25000',
    });
    expect(specific).toMatchObject({
      llmTimeoutMs: 12_000,
      narrativeTimeoutMs: 18_000,
      blueprintTimeoutMs: 45_000,
      llmCooldownMs: 15_000,
      geminiTimeoutMs: 25_000,
    });

    const blankFallsBack = resolveAiConfig({
      AI_TIMEOUT_MS: '22000',
      LOCAL_LLM_TIMEOUT_MS: '',
      GEMINI_TIMEOUT_MS: '   ',
    });
    expect(blankFallsBack).toMatchObject({
      llmTimeoutMs: 22_000,
      narrativeTimeoutMs: 22_000,
      blueprintTimeoutMs: 22_000,
      geminiTimeoutMs: 22_000,
    });

    const { config, warmup } = createAiDmProviderFromEnv({
      AI_MODE: 'local',
      AI_TIMEOUT_MS: '30000',
      LOCAL_LLM_TIMEOUT_MS: '15000',
      GEMINI_API_KEY: 'test',
    });
    expect(typeof warmup).toBe('function');
    expect(config.llmTimeoutMs).toBe(15_000);
    expect(config.narrativeTimeoutMs).toBe(15_000);
    expect(config.blueprintTimeoutMs).toBe(30_000);
    expect(config.geminiTimeoutMs).toBe(30_000);
  });

  it('fails over from unreachable primary LLM to Gemini fallback and then deterministic fallback', async () => {
    const room = generateDungeonGraph(30, 'normal', createSeededRng(1), 2).rooms['room_1']!;
    const input = {
      room,
      difficulty: 'normal' as const,
      bossSteeringActive: false,
      lead: { characterId: 'c1', characterName: 'Bram', source: 'text' as const, text: 'Open chest' },
      characters: [
        { id: 'c1', name: 'Bram', raceId: 'dwarf' as const, classId: 'fighter' as const, currentHp: 30, maxHp: 34 },
      ],
      recentLog: [],
    };

    const primaryLlm = {
      generateOriginStory: vi.fn().mockRejectedValue(new Error('offline')),
      generateRecap: vi.fn().mockRejectedValue(new Error('offline')),
      generateDungeonBlueprint: vi.fn().mockRejectedValue(new Error('offline')),
      resolveExploration: vi.fn().mockRejectedValue(new Error('offline')),
      resolveTownNpc: vi.fn().mockRejectedValue(new Error('offline')),
    };
    const fallbackLlm = {
      generateOriginStory: vi.fn().mockResolvedValue('Gemini origin!'),
      generateRecap: vi.fn().mockResolvedValue('Previously on Rune Masters... Gemini recap!'),
      generateDungeonBlueprint: vi.fn().mockResolvedValue(null),
      resolveExploration: vi.fn().mockResolvedValue({ narration: 'Gemini takes over!', effects: [] }),
      resolveTownNpc: vi.fn().mockResolvedValue({ reply: 'Gemini tavern whisper!', outcome: 'clue', clueText: 'Watch the cellar.' }),
    };

    const composite = new CompositeAiDmProvider({
      primaryLlm,
      fallbackLlm,
      ttsProvider: { name: 'browser', synthesize: async () => ({ audioBase64: '', mimeType: 'audio/wav' }) },
      sttProvider: { name: 'mock', transcribe: async () => 'mock' },
      healthMeta: {
        llm: 'local',
        llmFallback: 'gemini',
        tts: 'local',
        stt: 'local',
        sttFallback: 'gemini',
        aiNodeConfigured: true,
      },
      checkAiNodeReachable: vi.fn().mockResolvedValue(false),
    });

    expect((await composite.resolveExploration(input)).narration).toBe('Gemini takes over!');
    expect(await composite.generateOriginStory({
      partyName: 'Iron',
      dungeonTitle: 'Crypt',
      difficulty: 'normal',
      characters: [{ name: 'Bram', raceId: 'dwarf', classId: 'fighter' }],
    })).toBe('Gemini origin!');
    expect((await composite.getHealthInfo()).aiNodeReachable).toBe(false);

    // When fallback also fails -> deterministic narration
    fallbackLlm.resolveExploration.mockRejectedValueOnce(new Error('503'));
    expect((await composite.resolveExploration(input)).narration).toContain('Bram');
  });
});
