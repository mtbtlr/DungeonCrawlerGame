import { z } from 'zod';
import {
  AiEffectSchema,
  BiomeIdSchema,
  type CampaignStoryState,
  type DungeonGraph,
} from '@dungeon/shared';
import type {
  DungeonBlueprintInput,
  DungeonBlueprintResult,
  ExplorationPromptInput,
  OriginStoryInput,
  RecapInput,
  TownNpcPromptInput,
} from './aiDmProvider.js';

const DilemmaChoiceSchema = z.object({
  id: z.string().min(1).max(48),
  label: z.string().min(1).max(48),
  summary: z.string().min(1).max(160),
  effectTag: z.enum(['boon', 'gold', 'clue', 'nemesis_anger', 'heal', 'risk_trap']),
});

export const DungeonBlueprintSchema = z.object({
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
      storyBeat: z.string().min(1).max(500).optional(),
      trapDescription: z.string().min(1).max(320).optional(),
      dilemma: z
        .object({
          title: z.string().min(1).max(80),
          prompt: z.string().min(1).max(360),
          choices: z.array(DilemmaChoiceSchema).min(2).max(3),
        })
        .optional(),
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

export const TownNpcResponseSchema = z.object({
  reply: z.string().min(1).max(500),
  outcome: z.enum(['none', 'clue', 'quest', 'brawl']).default('none'),
  clueText: z.string().min(1).max(260).optional(),
  targetQuestId: z.string().min(1).max(80).optional(),
  advancesNemesis: z.boolean().optional(),
  questTitle: z.string().min(1).max(80).optional(),
  questHook: z.string().min(1).max(260).optional(),
  biomeId: BiomeIdSchema.optional(),
  relicName: z.string().min(1).max(80).optional(),
  brawlReason: z.string().min(1).max(200).optional(),
});

export const BLUEPRINT_JSON_SCHEMA = {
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
          storyBeat: { type: 'string' },
          trapDescription: { type: 'string' },
          dilemma: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              prompt: { type: 'string' },
              choices: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    label: { type: 'string' },
                    summary: { type: 'string' },
                    effectTag: {
                      type: 'string',
                      enum: ['boon', 'gold', 'clue', 'nemesis_anger', 'heal', 'risk_trap'],
                    },
                  },
                  required: ['id', 'label', 'summary', 'effectTag'],
                },
              },
            },
            required: ['title', 'prompt', 'choices'],
          },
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

export const DM_JSON_SCHEMA = {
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

export const TOWN_NPC_JSON_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    outcome: { type: 'string', enum: ['none', 'clue', 'quest', 'brawl'] },
    clueText: { type: 'string' },
    targetQuestId: { type: 'string' },
    advancesNemesis: { type: 'boolean' },
    questTitle: { type: 'string' },
    questHook: { type: 'string' },
    biomeId: {
      type: 'string',
      enum: ['sunken_crypt', 'lava_vault', 'frozen_sanctum', 'mossy_ruins', 'astral_spire'],
    },
    relicName: { type: 'string' },
    brawlReason: { type: 'string' },
  },
  required: ['reply', 'outcome'],
};

export const TOWN_NPC_SYSTEM_INSTRUCTION = `You are a vivid tavern NPC in the dark-fantasy town hub of Rune Masters.
Respond ONLY with valid JSON matching the schema. Keep reply punchy (2-3 sentences max) for reading aloud on a TV.
React to both leadAction and reactorAction (if present), plus the party's storySummary.
Choose outcome: "clue" (reveals a lead on a quest or advancesNemesis:true), "quest" (offers a special dungeon quest with questTitle, questHook, biomeId, relicName), "brawl" (ONLY if provoked or brawlUsed is false and tempers explode), or "none".
If brawlUsed is true, NEVER return outcome "brawl".`;

export const ORIGIN_STORY_SYSTEM_INSTRUCTION =
  'You are a vivid dark-fantasy Dungeon Master for Rune Masters. Return 3-5 dramatic sentences suitable for reading aloud on a TV.';

export const RECAP_SYSTEM_INSTRUCTION =
  'You are the Dungeon Master of Rune Masters. Return 3-4 punchy sentences starting with "Previously on Rune Masters..." suitable for reading aloud on a TV.';

export const BLUEPRINT_SYSTEM_INSTRUCTION =
  'You are a master dark-fantasy dungeon architect for Rune Masters. Return strictly valid JSON matching the schema.';

export const DM_SYSTEM_INSTRUCTION = `You are a brisk, vivid Dungeon Master for a heavy-combat couch co-op D&D crawler.
Respond ONLY with valid JSON matching the requested schema.
Keep narration punchy (2-4 sentences max) because it will be read aloud on a TV.
ALWAYS directly resolve the player's specific attempted action: clearly narrate what happens and whether it succeeds, fails, reveals a clue/trap, or requires a skillCheck.
Whenever an action has a chance of success or failure, include skillCheck with clear, distinct onPassSummary and onFailSummary telling the player exactly what they discovered or what went wrong.
Omit skillCheck and triggerCombat (do not return null) when not needed.
Only emit effects matching the exact enum values (grantGold, grantItem, doorReady, revealProp, applyTrapDamage).
Never alter HP, MP, or dice results directly in prose; use skillCheck, effects, or triggerCombat.
Do not repeat descriptions or grant duplicate loot for rooms where inspected or looted is already true.
If bossSteeringActive is true, guide the party unmistakably toward the next door and boss encounter.`;

export function truncateStr(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 3)}...` : trimmed;
}

export function sanitizeDmJson(rawObj: unknown): unknown {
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

export function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1]?.trim() ?? trimmed;
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage = 'Gemini request timed out',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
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

export function sanitizeTownNpcJson(rawObj: unknown): unknown {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return rawObj;
  const src = rawObj as Record<string, unknown>;
  const validOutcomes = new Set(['none', 'clue', 'quest', 'brawl']);
  const outcome =
    typeof src.outcome === 'string' && validOutcomes.has(src.outcome)
      ? src.outcome
      : 'none';
  const out: Record<string, unknown> = {
    reply: truncateStr(src.reply, 500) ?? 'The stranger studies you silently over a tankard.',
    outcome,
  };
  const clueText = truncateStr(src.clueText, 260);
  if (clueText) out.clueText = clueText;
  const targetQuestId = truncateStr(src.targetQuestId, 80);
  if (targetQuestId) out.targetQuestId = targetQuestId;
  if (typeof src.advancesNemesis === 'boolean') out.advancesNemesis = src.advancesNemesis;
  const questTitle = truncateStr(src.questTitle, 80);
  if (questTitle) out.questTitle = questTitle;
  const questHook = truncateStr(src.questHook, 260);
  if (questHook) out.questHook = questHook;
  const biomeCheck = BiomeIdSchema.safeParse(src.biomeId);
  if (biomeCheck.success) out.biomeId = biomeCheck.data;
  const relicName = truncateStr(src.relicName, 80);
  if (relicName) out.relicName = relicName;
  const brawlReason = truncateStr(src.brawlReason, 200);
  if (brawlReason) out.brawlReason = brawlReason;
  return out;
}

/**
 * Builds a compact structured Story Ledger digest strictly capped to <= 950 chars (~200-250 tokens)
 * so both local qwen3.5:9b (bounded num_ctx) and cloud Gemini maintain strong narrative continuity.
 */
export function buildCompactStorySummary(
  storyState?: CampaignStoryState | null,
  dungeonGraph?: DungeonGraph | null,
  originStory?: string | null,
): string {
  const parts: string[] = [];
  if (originStory?.trim()) {
    parts.push(`Origin: ${originStory.trim().slice(0, 140)}`);
  }
  if (storyState?.nemesis) {
    const n = storyState.nemesis;
    parts.push(
      `Nemesis: ${n.name} ${n.title} (Trail ${n.trailProgress}/${n.trailThreshold}). Scheme: ${n.scheme.slice(0, 90)}${n.lastReaction ? ` Last: ${n.lastReaction.slice(0, 70)}` : ''}`,
    );
  }
  if (dungeonGraph) {
    const objective = dungeonGraph.questObjective?.slice(0, 100);
    const lore = dungeonGraph.dungeonLore?.slice(0, 120);
    parts.push(
      `Dungeon: ${dungeonGraph.title}${objective ? ` | Goal: ${objective}` : ''}${lore ? ` | Lore: ${lore}` : ''}`,
    );
  }
  if (storyState?.activeClues.length) {
    const recentClues = storyState.activeClues
      .slice(-3)
      .map((c) => c.text.slice(0, 75))
      .join('; ');
    parts.push(`Clues: ${recentClues}`);
  }
  if (storyState?.decisions.length) {
    const recentDec = storyState.decisions
      .slice(-3)
      .map((d) => `${d.title}->${d.chosenLabel}`)
      .join('; ');
    parts.push(`Choices: ${recentDec}`);
  }
  const combined = parts.join(' || ');
  return combined.length > 950 ? `${combined.slice(0, 947)}...` : combined;
}

export function buildOriginStoryPrompt(input: OriginStoryInput): string {
  const bondLine = input.partyBond ? `Party Bond: ${input.partyBond}.` : '';
  const hookLine = input.partyHook ? `Shared Premise: ${input.partyHook}.` : '';
  const nemesisLine = input.nemesisSummary ? `Looming Nemesis: ${input.nemesisSummary}.` : '';
  const questLine = input.questObjective
    ? `Quest Objective: ${input.questObjective}.`
    : '';
  const loreLine = input.dungeonLore ? `Dungeon Lore: ${input.dungeonLore}.` : '';
  const heroDesc = input.characters
    .map((c) => {
      const trait = c.loreTrait ? `, ${c.loreTrait.replace('_', ' ')}` : '';
      const hook = c.loreHook ? ` ("${c.loreHook.slice(0, 80)}")` : '';
      return `${c.name} (${c.raceId} ${c.classId}${trait})${hook}`;
    })
    .join(', ');
  if (input.arrivingAtTown) {
    return `Write a dramatic 4-sentence permanent opening backstory for party "${input.partyName}" arriving at the Crimson Hearth Town Hub before their first dungeon. Weave in their traits, bond, and the looming Campaign Nemesis, and clearly explain what they must do in town: gear up at the Market, speak with Tavern locals for clues and special contracts, and choose their first Quest on the Quest Board. ${bondLine} ${hookLine} ${nemesisLine} ${questLine} ${loreLine} Heroes: ${heroDesc}.`;
  }
  return `Write a dramatic 4-sentence permanent origin chronicle for party "${input.partyName}" arriving at "${input.dungeonTitle}". Weave in their traits, bond, and the looming threat. ${bondLine} ${hookLine} ${nemesisLine} ${questLine} ${loreLine} Heroes: ${heroDesc}.`;
}

export function buildRecapPrompt(input: RecapInput): string {
  return JSON.stringify({
    task: 'Write a crisp, dramatic 3-4 sentence "Previously on Rune Masters..." recap to read aloud on a Smart TV as the party resumes their campaign.',
    partyName: input.partyName,
    status: input.status,
    dungeonTitle: input.dungeonTitle ?? null,
    currentRoomName: input.currentRoomName ?? null,
    ...(input.storySummary ? { storySummary: input.storySummary } : {}),
    campaignLog: input.campaignLog.slice(-5),
    recentLog: input.recentLog.slice(-6),
    heroes: input.characters.map(
      (c) => `${c.name} (Lv ${c.level} ${c.classId}, ${c.currentHp}/${c.maxHp} HP)`,
    ),
  });
}

export function buildDungeonBlueprintPrompt(input: DungeonBlueprintInput): string {
  return JSON.stringify({
    task: 'Invent a compelling dark-fantasy Rune Masters dungeon on a 2D branching maze: title, why the dungeon exists & what evil befell it (dungeonLore, 3-4 sentences), why the party was sent here (questObjective), overall storyline, and for EACH room a vivid name, a 2-sentence transitionStory, and an atmospheric 2-sentence description. For roomType "story" include storyBeat (2-3 sentences) and a dilemma object with 2-3 moral choices using valid effectTag values. For roomType "trap" include trapDescription.',
    partyName: input.partyName,
    difficulty: input.difficulty,
    durationMinutes: input.durationMinutes,
    ...(input.storySummary ? { storySummary: input.storySummary } : {}),
    ...(input.selectedQuestHook ? { selectedQuestHook: input.selectedQuestHook } : {}),
    ...(input.activeClues?.length ? { activeClues: input.activeClues.slice(-3) } : {}),
    ...(input.isNemesisShowdown ? { isNemesisShowdown: true } : {}),
    heroes: input.characters.map((c) => `${c.name} (${c.raceId} ${c.classId})`),
    rooms: input.rooms,
  });
}

export function buildExplorationUserPrompt(input: ExplorationPromptInput): string {
  return JSON.stringify({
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
    ...(input.storySummary ? { storySummary: input.storySummary } : {}),
    difficulty: input.difficulty,
    bossSteeringActive: input.bossSteeringActive,
    leadAction: input.lead,
    reactorAction: input.reactor ?? null,
    party: input.characters,
    recentLog: input.recentLog.slice(-6),
    resolvedSkillCheck: input.resolvedSkillCheck ?? null,
  });
}

export function buildTownNpcPrompt(input: TownNpcPromptInput): string {
  return JSON.stringify({
    npc: input.npc,
    partyName: input.partyName,
    tier: input.tier,
    ...(input.storySummary ? { storySummary: input.storySummary } : {}),
    brawlUsed: input.brawlUsed,
    availableQuests: input.quests.slice(0, 4),
    leadAction: input.lead,
    reactorAction: input.reactor ?? null,
  });
}

export function parseDungeonBlueprintJson(raw: string): DungeonBlueprintResult | null {
  const parsed = DungeonBlueprintSchema.safeParse(JSON.parse(extractJsonText(raw)));
  if (!parsed.success) {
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
        ...(r.storyBeat ? { storyBeat: r.storyBeat } : {}),
        ...(r.trapDescription ? { trapDescription: r.trapDescription } : {}),
        ...(r.dilemma ? { dilemma: r.dilemma } : {}),
        ...(Object.keys(propDescriptions).length > 0 ? { propDescriptions } : {}),
      };
    }),
  };
}
