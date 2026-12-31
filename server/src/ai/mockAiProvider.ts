import type { AiDmResponse } from '@dungeon/shared';
import {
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

/** Minimal valid silent 1-sample WAV file encoded as base64 for mock TTS playback. */
const SILENT_WAV_BASE64 =
  'UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export class MockAiDmProvider implements AiDmProvider {
  async generateOriginStory(input: OriginStoryInput): Promise<string> {
    return buildFallbackOriginStory(input);
  }

  async generateRecap(input: RecapInput): Promise<string> {
    return buildFallbackRecap(input);
  }

  async generateDungeonBlueprint(input: DungeonBlueprintInput): Promise<DungeonBlueprintResult> {
    const names = [
      'Crimson Threshold',
      'Hall of Shattered Runes',
      'Bloodstone Vault',
      'Weeping Ossuary',
      'Ashen Gallery',
      'Sanctum of the Rune Tyrant',
    ];
    return {
      title: 'Vault of the Blood Rune',
      storyline: `${input.partyName} descends into a forgotten citadel where crimson runes have woken ancient guardians.`,
      questObjective:
        'Shatter the Blood Rune Seal in the deepest sanctum and stop the risen Rune Tyrant before the curse consumes the valley.',
      dungeonLore:
        'Centuries ago, renegade runemasters built this subterranean vault to imprison a warlord bound in forbidden scarlet glyphs. Last night, the seal cracked, pouring ash and howling spirits across the borderlands—and the High Council sent your party to end it.',
      rooms: input.rooms.map((r, idx) => ({
        id: r.id,
        name:
          r.roomType === 'boss'
            ? 'Sanctum of the Rune Tyrant'
            : r.roomType === 'treasure'
              ? 'Gilded Reliquary Vault'
              : r.roomType === 'trap'
                ? r.trapName
                  ? `Corridor of the ${r.trapName}`
                  : 'Cursed Dart Corridor'
                : r.roomType === 'story'
                  ? 'Hall of Echoing Murals'
                  : (names[idx % (names.length - 1)] ?? `Chamber ${idx + 1}`),
        transitionStory:
          r.roomType === 'boss'
            ? 'The final iron gate groans open to a roar of crimson wind as the fractured seal blazes directly ahead.'
            : r.roomType === 'treasure'
              ? 'A hidden side alcove opens to reveal gleaming brass coffers untouched by looters.'
              : r.roomType === 'trap'
                ? 'A cold draft whispers through narrow grooves carved across the flagstones ahead.'
                : r.roomType === 'story'
                  ? 'Soft amber light drifts from ancient carvings etched along this quiet sanctuary.'
                  : `Cold air rushes down the narrow stairwell as the party pushes deeper into the vault toward the source of the curse.`,
        description:
          r.roomType === 'boss'
            ? 'A massive blood-red sigil burns across the floor as the dungeon overlord rises to meet you.'
            : r.roomType === 'treasure'
              ? 'Dusty gold glints along carved pedestals beside a heavy gilded vault chest.'
              : r.roomType === 'trap'
                ? 'Fresh scorch marks and hidden seam plates warn that a single careless step will spring the trap.'
                : r.roomType === 'story'
                  ? 'A towering rune monument preserves a lost chapter of the citadel’s tragic fall.'
                  : 'Red-lit braziers cast long shadows between rune-carved pillars as enemies wait ahead.',
        ...(r.roomType === 'story'
          ? {
              storyBeat:
                'The monument reveals how the Rune Tyrant betrayed the circle and shattered the containment glyph—striking first before his dark sigil gathers power is the key to victory.',
            }
          : {}),
        ...(r.roomType === 'trap'
          ? {
              trapDescription: `Worn pressure seams arm the ${r.trapName ?? 'hidden mechanism'}. Disarm it carefully before crossing onward.`,
            }
          : {}),
      })),
    };
  }

  async generateCharacterPortrait(input: PortraitInput): Promise<PortraitResult> {
    return {
      portraitDataUrl: buildFallbackPortraitSvg(input),
      isFallback: true,
      reason: 'Mock AI mode active (set AI_MODE=gemini for real AI portraits).',
    };
  }

  async resolveExploration(input: ExplorationPromptInput): Promise<AiDmResponse> {
    const lower = input.lead.text.toLowerCase();
    const firstChar = input.characters[0];

    if (input.resolvedSkillCheck) {
      return {
        narration: `${input.resolvedSkillCheck.actorName} ${
          input.resolvedSkillCheck.passed ? 'succeeds' : 'falters'
        }! ${input.resolvedSkillCheck.summary}`,
        effects: [],
      };
    }

    if (input.reactor) {
      if (firstChar && input.reactor.characterId !== firstChar.id) {
        return {
          narration: `${input.lead.characterName} starts to act, but ${input.reactor.characterName} leaps in to counter! Roll an opposed check to see who prevails.`,
          skillCheck: {
            actorCharacterId: input.lead.characterId,
            checkType: 'strength',
            dc: 12,
            opposedCharacterId: input.reactor.characterId,
            onPassSummary: `${input.lead.characterName} shakes free and pushes ahead!`,
            onFailSummary: `${input.reactor.characterName} holds them back just in time.`,
          },
          effects: [],
        };
      }
      return {
        narration: `${input.lead.characterName} moves quickly, while ${input.reactor.characterName} intercepts with a sharp warning across the chamber.`,
        effects: [],
      };
    }

    if (!input.room.cleared && (lower.includes('fight') || lower.includes('attack') || lower.includes('ambush') || lower.includes('open'))) {
      return {
        narration: `${input.lead.characterName} triggers an echo in ${input.room.name}. Weapons gleam in the dark—roll for combat!`,
        effects: [],
        triggerCombat: {
          reason: `${input.lead.characterName} provoked the room guardians.`,
          encounterTier: input.room.roomType === 'boss' ? 'boss' : 'standard',
        },
      };
    }

    if (lower.includes('loot') || lower.includes('chest') || lower.includes('search')) {
      if (input.room.looted) {
        return {
          narration: `${input.lead.characterName} checks the empty chest in ${input.room.name}, but nothing of value remains here.`,
          effects: [],
        };
      }
      return {
        narration: `${input.lead.characterName} pries open a dusty niche in ${input.room.name} and spots a glint of coin tucked behind cracked stone.`,
        effects: [
          { type: 'grantGold', amount: 15 },
          ...(input.lead.characterId
            ? [{ type: 'grantItem' as const, characterId: input.lead.characterId, rarity: 'common' as const }]
            : []),
        ],
      };
    }

    if (lower.includes('inspect') || lower.includes('look') || lower.includes('check')) {
      if (input.room.inspected) {
        return {
          narration: `${input.room.name} has already been thoroughly examined. Nothing new stirs along the walls.`,
          effects: [],
        };
      }
      return {
        narration: `${input.lead.characterName} studies the stonework and flickering brazier carefully. Roll Perception to spot hidden mechanisms.`,
        skillCheck: {
          actorCharacterId: input.lead.characterId,
          checkType: 'perception',
          dc: 11,
          onPassSummary: 'You spot a loose brick concealing scratch marks warning of enemies ahead.',
          onFailSummary: 'Dust stings your eyes and the shadows keep their secrets for now.',
        },
        effects: [],
      };
    }

    const steering = input.bossSteeringActive
      ? ' Cold air surges from the boss gate ahead—the final battle awaits!'
      : '';
    return {
      narration: `${input.lead.characterName} acts inside ${input.room.name}: "${input.lead.text}". The crypt settles around the party.${steering}`,
      effects: [],
    };
  }

  async resolveTownNpc(input: TownNpcPromptInput): Promise<TownNpcResponse> {
    return buildFallbackTownNpcResponse(input);
  }

  async transcribeAudio(_audioBase64: string, _mimeType: string): Promise<string> {
    return 'I inspect the ancient brazier and search for traps.';
  }

  async synthesizeSpeech(_text: string): Promise<TtsAudioResult> {
    return {
      audioBase64: SILENT_WAV_BASE64,
      mimeType: 'audio/wav',
    };
  }
}
