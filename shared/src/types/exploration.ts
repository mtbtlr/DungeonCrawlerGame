import { z } from 'zod';

export type SkillCheckType =
  | 'perception'
  | 'stealth'
  | 'arcana'
  | 'persuasion'
  | 'strength'
  | 'dexterity';

export const SkillCheckSchema = z.object({
  actorCharacterId: z.string().min(1),
  checkType: z.enum([
    'perception',
    'stealth',
    'arcana',
    'persuasion',
    'strength',
    'dexterity',
  ]),
  dc: z.number().int().min(5).max(30),
  opposedCharacterId: z
    .string()
    .min(1)
    .nullish()
    .transform((v) => v ?? undefined),
  onPassSummary: z.string().min(1).max(300),
  onFailSummary: z.string().min(1).max(300),
});

export const AiEffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('grantGold'), amount: z.number().int().min(1).max(500) }),
  z.object({
    type: z.literal('grantItem'),
    characterId: z.string().min(1),
    rarity: z.enum(['common', 'uncommon']),
  }),
  z.object({ type: z.literal('doorReady'), targetRoomId: z.string().min(1) }),
  z.object({
    type: z.literal('revealProp'),
    propId: z.string().min(1),
    description: z.string().min(1).max(300),
  }),
  z.object({
    type: z.literal('applyTrapDamage'),
    characterId: z.string().min(1),
    amount: z.number().int().min(1).max(30),
  }),
]);

export const AiDmResponseSchema = z.object({
  narration: z.string().min(1).max(600),
  skillCheck: SkillCheckSchema.nullish().transform((v) => v ?? undefined),
  effects: z.array(AiEffectSchema).default([]),
  triggerCombat: z
    .object({
      reason: z.string().min(1).max(200),
      encounterTier: z.enum(['standard', 'ambush', 'boss']),
    })
    .nullish()
    .transform((v) => v ?? undefined),
});

export type AiDmResponse = z.infer<typeof AiDmResponseSchema>;
export type SkillCheckRequest = z.infer<typeof SkillCheckSchema>;
export type AiEffect = z.infer<typeof AiEffectSchema>;

export type ExplorationVoicePhase =
  | 'idle'
  | 'lead_capturing'
  | 'react_window'
  | 'react_capturing'
  | 'resolving_ai_dm'
  | 'tts_playback';

export interface ExplorationActionInput {
  characterId: string;
  characterName: string;
  source: 'voice' | 'text' | 'chip' | 'door';
  text: string;
  targetRoomId?: string;
}

export interface ExplorationVoiceState {
  phase: ExplorationVoicePhase;
  lead: ExplorationActionInput | null;
  reactorCharacterId: string | null;
  reactorCharacterName: string | null;
  reactor: ExplorationActionInput | null;
  pendingDoorRoomId: string | null;
  windowExpiresAt: number | null; // server epoch ms for 3s timer
}

export interface SkillCheckRollResult {
  actorCharacterId: string;
  actorName: string;
  checkType: SkillCheckType;
  dc: number;
  rawD20: number;
  bonus: number;
  total: number;
  opposedName?: string;
  opposedRawD20?: number;
  opposedBonus?: number;
  opposedTotal?: number;
  passed: boolean;
  summary: string;
}
