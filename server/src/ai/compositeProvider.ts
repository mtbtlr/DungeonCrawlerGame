import type { AiDmResponse } from '@dungeon/shared';
import {
  buildFallbackNarration,
  buildFallbackOriginStory,
  buildFallbackPortraitSvg,
  buildFallbackRecap,
  buildFallbackTownNpcResponse,
  type AiDmProvider,
  type AiHealthInfo,
  type DungeonBlueprintInput,
  type DungeonBlueprintResult,
  type ExplorationPromptInput,
  type OriginStoryInput,
  type PortraitInput,
  type PortraitResult,
  type RecapInput,
  type TownNpcPromptInput,
  type TownNpcResponse,
  type TtsAudioResult,
} from './aiDmProvider.js';
import type { LlmTextBackend } from './localLlmProvider.js';
import type { SttProvider } from './sttProviders.js';
import type { TtsBackend } from './ttsProviders.js';

export interface CompositeAiDmOptions {
  primaryLlm: LlmTextBackend;
  fallbackLlm?: LlmTextBackend;
  portraitProvider?: (input: PortraitInput) => Promise<PortraitResult>;
  ttsProvider: TtsBackend;
  sttProvider: SttProvider;
  healthMeta: Omit<AiHealthInfo, 'aiNodeReachable'>;
  checkAiNodeReachable?: () => Promise<boolean>;
  healthCacheMs?: number;
}

/**
 * Unified server-side AI DM adapter combining decoupled LLM (+ failover), TTS, STT,
 * portraits, and cached AI Node reachability checks behind `AiDmProvider`.
 */
export class CompositeAiDmProvider implements AiDmProvider {
  private readonly healthCacheMs: number;
  private cachedReachable: { value: boolean; expiresAtMs: number } | null = null;

  constructor(private readonly opts: CompositeAiDmOptions) {
    this.healthCacheMs = opts.healthCacheMs ?? 10_000;
  }

  async generateOriginStory(input: OriginStoryInput): Promise<string> {
    try {
      return await this.opts.primaryLlm.generateOriginStory(input);
    } catch (err) {
      if (this.opts.fallbackLlm) {
        console.warn('[ai] primary LLM failed on origin story; failing over:', err instanceof Error ? err.message : err);
        try {
          return await this.opts.fallbackLlm.generateOriginStory(input);
        } catch (fbErr) {
          console.warn('[ai] fallback LLM failed on origin story:', fbErr instanceof Error ? fbErr.message : fbErr);
        }
      }
      return buildFallbackOriginStory(input);
    }
  }

  async generateRecap(input: RecapInput): Promise<string> {
    try {
      return await this.opts.primaryLlm.generateRecap(input);
    } catch (err) {
      if (this.opts.fallbackLlm) {
        console.warn('[ai] primary LLM failed on recap; failing over:', err instanceof Error ? err.message : err);
        try {
          return await this.opts.fallbackLlm.generateRecap(input);
        } catch (fbErr) {
          console.warn('[ai] fallback LLM failed on recap:', fbErr instanceof Error ? fbErr.message : fbErr);
        }
      }
      return buildFallbackRecap(input);
    }
  }

  async generateDungeonBlueprint(
    input: DungeonBlueprintInput,
  ): Promise<DungeonBlueprintResult | null> {
    try {
      const bp = await this.opts.primaryLlm.generateDungeonBlueprint(input);
      if (bp) return bp;
    } catch (err) {
      console.warn('[ai] primary LLM failed on blueprint; failing over:', err instanceof Error ? err.message : err);
    }
    if (this.opts.fallbackLlm) {
      try {
        return await this.opts.fallbackLlm.generateDungeonBlueprint(input);
      } catch (fbErr) {
        console.warn('[ai] fallback LLM failed on blueprint:', fbErr instanceof Error ? fbErr.message : fbErr);
      }
    }
    return null;
  }

  async generateCharacterPortrait(input: PortraitInput): Promise<PortraitResult> {
    if (this.opts.portraitProvider) {
      try {
        return await this.opts.portraitProvider(input);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          portraitDataUrl: buildFallbackPortraitSvg(input),
          isFallback: true,
          reason: msg.slice(0, 140),
        };
      }
    }
    return {
      portraitDataUrl: buildFallbackPortraitSvg(input),
      isFallback: true,
      reason: 'Pre-generated portraits active (cloud image generation disabled).',
    };
  }

  async resolveExploration(input: ExplorationPromptInput): Promise<AiDmResponse> {
    try {
      return await this.opts.primaryLlm.resolveExploration(input);
    } catch (err) {
      if (this.opts.fallbackLlm) {
        console.warn('[ai] primary LLM failed on exploration; failing over:', err instanceof Error ? err.message : err);
        try {
          return await this.opts.fallbackLlm.resolveExploration(input);
        } catch (fbErr) {
          console.warn('[ai] fallback LLM failed on exploration:', fbErr instanceof Error ? fbErr.message : fbErr);
        }
      }
      return buildFallbackNarration(input);
    }
  }

  async resolveTownNpc(input: TownNpcPromptInput): Promise<TownNpcResponse> {
    try {
      return await this.opts.primaryLlm.resolveTownNpc(input);
    } catch (err) {
      if (this.opts.fallbackLlm) {
        console.warn('[ai] primary LLM failed on town NPC; failing over:', err instanceof Error ? err.message : err);
        try {
          return await this.opts.fallbackLlm.resolveTownNpc(input);
        } catch (fbErr) {
          console.warn('[ai] fallback LLM failed on town NPC:', fbErr instanceof Error ? fbErr.message : fbErr);
        }
      }
      return buildFallbackTownNpcResponse(input);
    }
  }

  transcribeAudio(audioBase64: string, mimeType: string): Promise<string> {
    return this.opts.sttProvider.transcribe(audioBase64, mimeType);
  }

  synthesizeSpeech(text: string): Promise<TtsAudioResult> {
    return this.opts.ttsProvider.synthesize(text);
  }

  async getHealthInfo(): Promise<AiHealthInfo> {
    const info: AiHealthInfo = { ...this.opts.healthMeta };
    if (this.opts.healthMeta.aiNodeConfigured && this.opts.checkAiNodeReachable) {
      const now = Date.now();
      if (this.cachedReachable && now < this.cachedReachable.expiresAtMs) {
        info.aiNodeReachable = this.cachedReachable.value;
      } else {
        const reachable = await this.opts.checkAiNodeReachable().catch(() => false);
        this.cachedReachable = { value: reachable, expiresAtMs: now + this.healthCacheMs };
        info.aiNodeReachable = reachable;
      }
    }
    return info;
  }
}
