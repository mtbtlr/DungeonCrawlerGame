import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { AiDmResponseSchema, AiEffectSchema, type AiDmResponse } from '@dungeon/shared';
import {
  buildFallbackNarration,
  buildFallbackOriginStory,
  buildFallbackPortraitSvg,
  buildFallbackRecap,
  type AiDmProvider,
  type DungeonBlueprintInput,
  type DungeonBlueprintResult,
  type ExplorationPromptInput,
  type OriginStoryInput,
  type PortraitInput,
  type PortraitResult,
  type RecapInput,
  type TtsAudioResult,
} from './aiDmProvider.js';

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

const DungeonBlueprintSchema = z.object({
  title: z.string().min(1).max(80),
  storyline: z.string().min(1).max(500),
  questObjective: z.string().min(1).max(260),
  dungeonLore: z.string().min(1).max(650),
  rooms: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1).max(80),
      transitionStory: z.string().min(1).max(400).optional(),
      description: z.string().min(1).max(400),
      propDescriptions: z.record(z.string()).optional(),
      propUpdates: z
        .array(
          z.object({
            propId: z.string().min(1),
            description: z.string().min(1),
          }),
        )
        .optional(),
    }),
  ),
});

const BLUEPRINT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    storyline: { type: 'string' },
    questObjective: { type: 'string' },
    dungeonLore: { type: 'string' },
    rooms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          transitionStory: { type: 'string' },
          description: { type: 'string' },
          propUpdates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                propId: { type: 'string' },
                description: { type: 'string' },
              },
              required: ['propId', 'description'],
            },
          },
        },
        required: ['id', 'name', 'transitionStory', 'description'],
      },
    },
  },
  required: ['title', 'storyline', 'questObjective', 'dungeonLore', 'rooms'],
};

export interface GeminiProviderOptions {
  apiKey?: string;
  timeoutMs?: number;
  client?: InteractionsClientLike;
  betaClient?: InteractionsClientLike;
}

const DM_JSON_SCHEMA = {
  type: 'object',
  properties: {
    narration: { type: 'string' },
    skillCheck: {
      type: 'object',
      properties: {
        actorCharacterId: { type: 'string' },
        checkType: {
          type: 'string',
          enum: ['perception', 'stealth', 'arcana', 'persuasion', 'strength', 'dexterity'],
        },
        dc: { type: 'integer' },
        opposedCharacterId: { type: 'string' },
        onPassSummary: { type: 'string' },
        onFailSummary: { type: 'string' },
      },
      required: ['actorCharacterId', 'checkType', 'dc', 'onPassSummary', 'onFailSummary'],
    },
    effects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['grantGold', 'grantItem', 'doorReady', 'revealProp', 'applyTrapDamage'],
          },
          amount: { type: 'integer' },
          characterId: { type: 'string' },
          rarity: { type: 'string', enum: ['common', 'uncommon'] },
          targetRoomId: { type: 'string' },
          propId: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['type'],
      },
    },
    triggerCombat: {
      type: 'object',
      properties: {
        reason: { type: 'string' },
        encounterTier: { type: 'string', enum: ['standard', 'ambush', 'boss'] },
      },
      required: ['reason', 'encounterTier'],
    },
  },
  required: ['narration'],
};

const DM_SYSTEM_INSTRUCTION = `You are a brisk, vivid Dungeon Master for a heavy-combat couch co-op D&D crawler.
Respond ONLY with valid JSON matching the requested schema.
Keep narration punchy (2-4 sentences max) because it will be read aloud on a TV.
ALWAYS directly resolve the player's specific attempted action: clearly narrate what happens and whether it succeeds, fails, reveals a clue/trap, or requires a skillCheck.
Whenever an action has a chance of success or failure, include skillCheck with clear, distinct onPassSummary and onFailSummary telling the player exactly what they discovered or what went wrong.
Omit skillCheck and triggerCombat (do not return null) when not needed.
Only emit effects matching the exact enum values (grantGold, grantItem, doorReady, revealProp, applyTrapDamage).
Never alter HP, MP, or dice results directly in prose; use skillCheck, effects, or triggerCombat.
Do not repeat descriptions or grant duplicate loot for rooms where inspected or looted is already true.
If bossSteeringActive is true, guide the party unmistakably toward the next door and boss encounter.`;

function truncateStr(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 3)}...` : trimmed;
}

function sanitizeDmJson(rawObj: unknown): unknown {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return rawObj;
  const src = rawObj as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  const narration = truncateStr(src.narration, 600);
  if (narration) out.narration = narration;

  if (src.skillCheck && typeof src.skillCheck === 'object' && !Array.isArray(src.skillCheck)) {
    const sc = src.skillCheck as Record<string, unknown>;
    const rawDc = typeof sc.dc === 'number' && Number.isFinite(sc.dc) ? Math.round(sc.dc) : 12;
    const opposedId = truncateStr(sc.opposedCharacterId, 120);
    out.skillCheck = {
      actorCharacterId: truncateStr(sc.actorCharacterId, 120),
      checkType: sc.checkType,
      dc: Math.max(5, Math.min(30, rawDc)),
      ...(opposedId ? { opposedCharacterId: opposedId } : {}),
      onPassSummary: truncateStr(sc.onPassSummary, 300),
      onFailSummary: truncateStr(sc.onFailSummary, 300),
    };
  }

  if (Array.isArray(src.effects)) {
    const validEffects: unknown[] = [];
    for (const item of src.effects) {
      const checked = AiEffectSchema.safeParse(item);
      if (checked.success) {
        validEffects.push(checked.data);
      }
    }
    out.effects = validEffects;
  } else {
    out.effects = [];
  }

  if (
    src.triggerCombat &&
    typeof src.triggerCombat === 'object' &&
    !Array.isArray(src.triggerCombat)
  ) {
    const tc = src.triggerCombat as Record<string, unknown>;
    const reason = truncateStr(tc.reason, 200);
    if (reason) {
      out.triggerCombat = {
        reason,
        encounterTier: tc.encounterTier,
      };
    }
  }

  return out;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Gemini request timed out')), timeoutMs);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1]?.trim() ?? trimmed;
}

/**
 * Google Gemini API adapter using the current Interactions API:
 * - DM Structured JSON: `gemini-4-hydrogen`
 * - Speech-to-Text: `gemini-transcribe-1` (`v1beta`)
 * - Text-to-Speech: `gemini-3.8-flash-lite-tts`
 */
export class GeminiAiDmProvider implements AiDmProvider {
  private readonly client: InteractionsClientLike;
  private readonly betaClient: InteractionsClientLike;
  private readonly timeoutMs: number;

  constructor(options: GeminiProviderOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 15000;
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

  async generateOriginStory(input: OriginStoryInput): Promise<string> {
    const questLine = input.questObjective
      ? `Quest Objective: ${input.questObjective}.`
      : '';
    const loreLine = input.dungeonLore ? `Dungeon Lore: ${input.dungeonLore}.` : '';
    const prompt = `Write a dramatic 4-sentence opening chronicle for party "${input.partyName}" arriving at "${input.dungeonTitle}". Weave in WHY the heroes were sent here and their bond. ${questLine} ${loreLine} Heroes: ${input.characters
      .map((c) => `${c.name} (${c.raceId} ${c.classId})`)
      .join(', ')}.`;
    try {
      const response = await withTimeout(
        this.client.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction:
            'You are a vivid dark-fantasy Dungeon Master for Rune Masters. Return 3-5 dramatic sentences suitable for reading aloud on a TV.',
          input: prompt,
        }),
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
    const prompt = JSON.stringify({
      task: 'Write a crisp, dramatic 3-4 sentence "Previously on Rune Masters..." recap to read aloud on a Smart TV as the party resumes their campaign.',
      partyName: input.partyName,
      status: input.status,
      dungeonTitle: input.dungeonTitle ?? null,
      currentRoomName: input.currentRoomName ?? null,
      campaignLog: input.campaignLog.slice(-5),
      recentLog: input.recentLog.slice(-6),
      heroes: input.characters.map(
        (c) => `${c.name} (Lv ${c.level} ${c.classId}, ${c.currentHp}/${c.maxHp} HP)`,
      ),
    });
    try {
      const response = await withTimeout(
        this.client.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction:
            'You are the Dungeon Master of Rune Masters. Return 3-4 punchy sentences starting with "Previously on Rune Masters..." suitable for reading aloud on a TV.',
          input: prompt,
        }),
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
    const prompt = JSON.stringify({
      task: 'Invent a compelling dark-fantasy Rune Masters dungeon: title, why the dungeon exists & what evil befell it (dungeonLore, 3-4 sentences), why the party was sent here (questObjective: rescue a captive, break a curse, defeat an ancient foe, or recover a relic), overall storyline, and for EACH room a vivid name, a 2-sentence transitionStory narrating the journey through the doorway advancing the quest, and an atmospheric 2-sentence room description.',
      partyName: input.partyName,
      difficulty: input.difficulty,
      durationMinutes: input.durationMinutes,
      heroes: input.characters.map((c) => `${c.name} (${c.raceId} ${c.classId})`),
      rooms: input.rooms,
    });
    try {
      const response = await withTimeout(
        this.client.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction:
            'You are a master dark-fantasy dungeon architect for Rune Masters. Return strictly valid JSON matching the schema.',
          input: prompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: BLUEPRINT_JSON_SCHEMA,
          },
        }),
        Math.max(this.timeoutMs, 15000),
      );
      const raw = response.output_text;
      if (!raw) return null;
      const parsed = DungeonBlueprintSchema.safeParse(JSON.parse(extractJsonText(raw)));
      if (!parsed.success) {
        console.error('[gemini] blueprint schema validation failed:', parsed.error.issues);
        return null;
      }
      return {
        title: parsed.data.title,
        storyline: parsed.data.storyline,
        questObjective: parsed.data.questObjective,
        dungeonLore: parsed.data.dungeonLore,
        rooms: parsed.data.rooms.map((r) => {
          const propDescriptions: Record<string, string> = { ...(r.propDescriptions ?? {}) };
          for (const upd of r.propUpdates ?? []) {
            propDescriptions[upd.propId] = upd.description;
          }
          return {
            id: r.id,
            name: r.name,
            transitionStory: r.transitionStory,
            description: r.description,
            ...(Object.keys(propDescriptions).length > 0 ? { propDescriptions } : {}),
          };
        }),
      };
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
    const userPrompt = JSON.stringify({
      room: {
        id: input.room.id,
        name: input.room.name,
        type: input.room.roomType,
        cleared: input.room.cleared,
        inspected: input.room.inspected,
        looted: input.room.looted,
        props: input.room.props.map((p) => ({ id: p.id, label: p.label, kind: p.kind })),
        doors: input.room.doors.map((d) => ({ targetRoomId: d.targetRoomId, label: d.label })),
      },
      difficulty: input.difficulty,
      bossSteeringActive: input.bossSteeringActive,
      leadAction: input.lead,
      reactorAction: input.reactor ?? null,
      party: input.characters,
      recentLog: input.recentLog.slice(-6),
      resolvedSkillCheck: input.resolvedSkillCheck ?? null,
    });

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await withTimeout(
          this.client.interactions.create({
            model: 'gemini-4-hydrogen',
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
          }),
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
    const response = await withTimeout(
      this.client.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: text,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice: 'achernar', language: 'en-US' }],
        },
      }),
      this.timeoutMs,
    );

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
    return { audioBase64: data, mimeType };
  }
}
