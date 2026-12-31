import { GoogleGenAI } from '@google/genai';
import { AiDmResponseSchema, type AiDmResponse } from '@dungeon/shared';
import {
  buildFallbackNarration,
  buildFallbackOriginStory,
  buildFallbackPortraitSvg,
  buildFallbackRecap,
  buildFallbackTownNpcResponse,
  type AiDmProvider,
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
import {
  BLUEPRINT_JSON_SCHEMA,
  BLUEPRINT_SYSTEM_INSTRUCTION,
  buildDungeonBlueprintPrompt,
  buildExplorationUserPrompt,
  buildOriginStoryPrompt,
  buildRecapPrompt,
  buildTownNpcPrompt,
  DM_JSON_SCHEMA,
  DM_SYSTEM_INSTRUCTION,
  extractJsonText,
  ORIGIN_STORY_SYSTEM_INSTRUCTION,
  parseDungeonBlueprintJson,
  RECAP_SYSTEM_INSTRUCTION,
  sanitizeDmJson,
  sanitizeTownNpcJson,
  TOWN_NPC_JSON_SCHEMA,
  TOWN_NPC_SYSTEM_INSTRUCTION,
  TownNpcResponseSchema,
  withTimeout,
} from './dmPrompts.js';

export interface InteractionsClientLike {
  interactions: {
    create(params: Record<string, unknown>): Promise<{
      output_text?: string | null;
      output_audio?: { data?: string; mime_type?: string } | null;
      output_image?: { data?: string; mime_type?: string } | null;
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; data?: string; mime_type?: string }>;
      }>;
    }>;
  };
}

export interface GeminiProviderOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  ttsTimeoutMs?: number;
  ttsRateLimitCooldownMs?: number;
  maxTtsCacheEntries?: number;
  client?: InteractionsClientLike;
  betaClient?: InteractionsClientLike;
}

/**
 * Google Gemini API adapter using the current Interactions API:
 * - DM Structured JSON: `gemini-3.5-flash-lite` (default) with fallback to `gemini-4-hydrogen` / `gemini-3.1-flash-lite`
 * - Speech-to-Text: `gemini-transcribe-1` (`v1beta`)
 * - Text-to-Speech: `gemini-3.8-flash-lite-tts` (`v1beta`)
 */
export class GeminiAiDmProvider implements AiDmProvider {
  private readonly client: InteractionsClientLike;
  private readonly betaClient: InteractionsClientLike;
  private readonly timeoutMs: number;
  private readonly ttsTimeoutMs: number;
  private readonly ttsRateLimitCooldownMs: number;
  private readonly maxTtsCacheEntries: number;
  private readonly ttsCache = new Map<string, TtsAudioResult>();
  private ttsRateLimitedUntilMs = 0;
  private readonly textModels: string[];

  constructor(options: GeminiProviderOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.ttsTimeoutMs = options.ttsTimeoutMs ?? Math.min(this.timeoutMs, 5000);
    this.ttsRateLimitCooldownMs = options.ttsRateLimitCooldownMs ?? 60_000;
    this.maxTtsCacheEntries = options.maxTtsCacheEntries ?? 40;
    const primaryModel = (
      options.model ??
      process.env.GEMINI_MODEL ??
      'gemini-3.5-flash-lite'
    ).trim();
    this.textModels = Array.from(
      new Set([
        primaryModel || 'gemini-3.5-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-4-hydrogen',
        'gemini-3.1-flash-lite',
      ]),
    );
    const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
    this.client =
      options.client ??
      (new GoogleGenAI({ apiKey }) as unknown as InteractionsClientLike);
    this.betaClient =
      options.betaClient ??
      (new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: { apiVersion: 'v1beta' },
      }) as unknown as InteractionsClientLike);
  }

  private async createTextWithFallback(
    params: Record<string, unknown>,
    timeoutMs: number,
  ) {
    let lastError: unknown;
    for (const model of this.textModels) {
      try {
        return await withTimeout(
          this.client.interactions.create({ ...params, model }),
          timeoutMs,
        );
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[gemini] model ${model} failed (${msg.slice(0, 120)}), trying fallback...`);
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error(String(lastError ?? 'All Gemini text models failed'));
  }

  async generateOriginStory(input: OriginStoryInput): Promise<string> {
    const prompt = buildOriginStoryPrompt(input);
    try {
      const response = await this.createTextWithFallback(
        {
          system_instruction: ORIGIN_STORY_SYSTEM_INSTRUCTION,
          input: prompt,
        },
        this.timeoutMs,
      );
      const text = response.output_text?.trim();
      return text && text.length > 0 ? text : buildFallbackOriginStory(input);
    } catch (err) {
      console.error('[gemini] generateOriginStory failed:', err);
      return buildFallbackOriginStory(input);
    }
  }

  async generateRecap(input: RecapInput): Promise<string> {
    const prompt = buildRecapPrompt(input);
    try {
      const response = await this.createTextWithFallback(
        {
          system_instruction: RECAP_SYSTEM_INSTRUCTION,
          input: prompt,
        },
        this.timeoutMs,
      );
      const text = response.output_text?.trim();
      return text && text.length > 0 ? text : buildFallbackRecap(input);
    } catch (err) {
      console.error('[gemini] generateRecap failed:', err);
      return buildFallbackRecap(input);
    }
  }

  async generateDungeonBlueprint(
    input: DungeonBlueprintInput,
  ): Promise<DungeonBlueprintResult | null> {
    const prompt = buildDungeonBlueprintPrompt(input);
    try {
      const response = await this.createTextWithFallback(
        {
          system_instruction: BLUEPRINT_SYSTEM_INSTRUCTION,
          input: prompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: BLUEPRINT_JSON_SCHEMA,
          },
        },
        Math.max(this.timeoutMs, 25000),
      );
      const raw = response.output_text;
      if (!raw) return null;
      const result = parseDungeonBlueprintJson(raw);
      if (!result) {
        console.error('[gemini] blueprint schema validation failed');
        return null;
      }
      return result;
    } catch (err) {
      console.error('[gemini] blueprint generation failed, using defaults:', err);
      return null;
    }
  }

  async generateCharacterPortrait(input: PortraitInput): Promise<PortraitResult> {
    const race = input.raceId.replace('_', ' ');
    const cls = input.classId.replace('_', ' ');
    const look =
      input.appearance.trim() || `determined ${race} ${cls} bearing glowing blood-red runes`;
    const prompt = `Painterly dark-fantasy RPG character portrait, head and shoulders centered, dramatic torchlight rim glow, deep crimson and obsidian background. Character: ${input.name}, a ${race} ${cls}. Appearance: ${look}. Crisp detail, no text, no watermark, no frame.`;

    const extractImage = (response: {
      output_image?: { data?: string; mime_type?: string } | null;
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; data?: string; mime_type?: string }>;
      }>;
    }): { data: string; mimeType: string } | null => {
      if (response.output_image?.data) {
        return {
          data: response.output_image.data,
          mimeType: response.output_image.mime_type ?? 'image/jpeg',
        };
      }
      if (Array.isArray(response.steps)) {
        for (const step of response.steps) {
          if (step.type !== 'model_output') continue;
          for (const item of step.content ?? []) {
            if (item.type === 'image' && item.data) {
              return { data: item.data, mimeType: item.mime_type ?? 'image/jpeg' };
            }
          }
        }
      }
      return null;
    };

    const attempts: Array<{ model: string; body: Record<string, unknown> }> = [
      {
        model: 'gemini-3.1-flash-lite-image',
        body: {
          model: 'gemini-3.1-flash-lite-image',
          input: prompt,
          response_format: { type: 'image', aspect_ratio: '1:1', image_size: '1K' },
        },
      },
      {
        model: 'gemini-nano-banana-2.1',
        body: {
          model: 'gemini-nano-banana-2.1',
          input: prompt,
          response_format: { type: 'image', aspect_ratio: '1:1' },
        },
      },
    ];

    let lastReason = 'No image returned from Gemini.';
    for (const attempt of attempts) {
      try {
        const response = await withTimeout(
          this.client.interactions.create(attempt.body),
          Math.max(this.timeoutMs, 35000),
        );
        const img = extractImage(response);
        if (img) {
          return {
            portraitDataUrl: `data:${img.mimeType};base64,${img.data}`,
            isFallback: false,
          };
        }
        lastReason = `${attempt.model} returned no image payload.`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[gemini] portrait attempt (${attempt.model}) failed:`, msg);
        lastReason = `${attempt.model}: ${msg.slice(0, 140)}`;
      }
    }

    return {
      portraitDataUrl: buildFallbackPortraitSvg(input),
      isFallback: true,
      reason: lastReason,
    };
  }

  async resolveExploration(input: ExplorationPromptInput): Promise<AiDmResponse> {
    const userPrompt = buildExplorationUserPrompt(input);

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.createTextWithFallback(
          {
            system_instruction:
              attempt === 0
                ? DM_SYSTEM_INSTRUCTION
                : `${DM_SYSTEM_INSTRUCTION}\nPREVIOUS OUTPUT WAS INVALID JSON. Return strictly valid JSON.`,
            input: userPrompt,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: DM_JSON_SCHEMA,
            },
          },
          this.timeoutMs,
        );

        const raw = response.output_text;
        if (!raw) {
          console.error(`[gemini] resolveExploration attempt ${attempt + 1} returned empty output_text`);
          continue;
        }
        const parsedJson = sanitizeDmJson(JSON.parse(extractJsonText(raw)));
        const validated = AiDmResponseSchema.safeParse(parsedJson);
        if (validated.success) {
          return validated.data;
        }
        console.error(
          `[gemini] resolveExploration attempt ${attempt + 1} schema validation failed:`,
          validated.error.issues,
        );
      } catch (err) {
        console.error(`[gemini] resolveExploration attempt ${attempt + 1} failed:`, err);
        if (err instanceof Error && err.message.includes('timed out')) {
          return buildFallbackNarration(input);
        }
        // Retry once on JSON parse / schema validation error
      }
    }

    return buildFallbackNarration(input);
  }

  async resolveTownNpc(input: TownNpcPromptInput): Promise<TownNpcResponse> {
    const userPrompt = buildTownNpcPrompt(input);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.createTextWithFallback(
          {
            system_instruction:
              attempt === 0
                ? TOWN_NPC_SYSTEM_INSTRUCTION
                : `${TOWN_NPC_SYSTEM_INSTRUCTION}\nPREVIOUS OUTPUT WAS INVALID JSON. Return strictly valid JSON.`,
            input: userPrompt,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: TOWN_NPC_JSON_SCHEMA,
            },
          },
          this.timeoutMs,
        );
        const raw = response.output_text;
        if (!raw) continue;
        const validated = TownNpcResponseSchema.safeParse(
          sanitizeTownNpcJson(JSON.parse(extractJsonText(raw))),
        );
        if (validated.success) {
          return validated.data;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('timed out')) {
          break;
        }
      }
    }
    return buildFallbackTownNpcResponse(input);
  }

  async transcribeAudio(audioBase64: string, mimeType: string): Promise<string> {
    // Strip codec parameters like ";codecs=opus" which can trigger HTTP 400 on STT
    const cleanMime = (mimeType || 'audio/webm').split(';')[0]?.trim() || 'audio/webm';
    const response = await withTimeout(
      this.betaClient.interactions.create({
        model: 'gemini-transcribe-1',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: cleanMime,
          },
        ],
        generation_config: {
          transcription_config: {
            mode: 'smart',
            language_codes: ['en-US'],
            custom_vocabulary: [
              'RuneForged',
              'Paladin',
              'Berserker',
              'Wizard',
              'White Wizard',
              'Ranger',
              'Rogue',
              'Fighter',
              'First Aid Rune',
              'Blood Tap Rune',
              'Twin Blessing Rune',
              'goblin',
              'skeleton',
              'altar',
              'chest',
            ],
          },
        },
      }),
      this.timeoutMs,
    );
    return response.output_text?.trim() || 'I inspect the room carefully.';
  }

  async synthesizeSpeech(text: string): Promise<TtsAudioResult> {
    const cacheKey = text.trim();
    const cached = this.ttsCache.get(cacheKey);
    if (cached) {
      // Refresh LRU recency
      this.ttsCache.delete(cacheKey);
      this.ttsCache.set(cacheKey, cached);
      return cached;
    }

    if (Date.now() < this.ttsRateLimitedUntilMs) {
      throw new Error('Gemini TTS rate-limit cooldown active');
    }

    let response;
    try {
      response = await withTimeout(
        this.betaClient.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: text,
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice: 'achernar', language: 'en-US' }],
          },
        }),
        this.ttsTimeoutMs,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/429|rate limit|resource_exhausted|quota/i.test(msg)) {
        this.ttsRateLimitedUntilMs = Date.now() + this.ttsRateLimitCooldownMs;
        console.warn(
          `[gemini] TTS hit rate limit; cooling down for ${Math.round(this.ttsRateLimitCooldownMs / 1000)}s.`,
        );
      }
      throw err;
    }

    let data = response.output_audio?.data;
    let mimeType = response.output_audio?.mime_type ?? 'audio/wav';
    if (!data && Array.isArray(response.steps)) {
      for (const step of response.steps) {
        if (step.type !== 'model_output') continue;
        for (const item of step.content ?? []) {
          if (item.type === 'audio' && item.data) {
            data = item.data;
            mimeType = item.mime_type ?? mimeType;
          }
        }
      }
    }
    if (!data) {
      throw new Error('TTS response missing audio payload');
    }

    const result: TtsAudioResult = { audioBase64: data, mimeType };
    this.ttsCache.set(cacheKey, result);
    if (this.ttsCache.size > this.maxTtsCacheEntries) {
      const oldestKey = this.ttsCache.keys().next().value;
      if (oldestKey !== undefined) this.ttsCache.delete(oldestKey);
    }
    return result;
  }
}
