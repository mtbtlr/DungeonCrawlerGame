import { describe, expect, it } from 'vitest';
import {
  createInitialNemesis,
  createSeededRng,
  generateDungeonGraph,
  type CampaignStoryState,
} from '@dungeon/shared';
import {
  buildCompactStorySummary,
  parseDungeonBlueprintJson,
  sanitizeTownNpcJson,
  TownNpcResponseSchema,
} from '../dmPrompts.js';

describe('dmPrompts compact story ledger & Town NPC sanitization', () => {
  it('caps buildCompactStorySummary within 950 chars even with full chronicle history', () => {
    const graph = generateDungeonGraph(30, 'normal', createSeededRng(10), 2);
    graph.questObjective = 'Shatter the Ash Seal and stop the crimson blight before dawn breaks across the border valley.';
    graph.dungeonLore = 'Forged by fallen runemasters, this sunken crypt imprisoned a warlord who now awakens under blood-red runes.';

    const storyState: CampaignStoryState = {
      nemesis: {
        ...createInitialNemesis(1, 'seed'),
        trailProgress: 2,
        lastReaction: 'Malakor laughs from the shadows and doubles the bounty on your heads!',
      },
      activeClues: Array.from({ length: 8 }, (_, i) => ({
        id: `clue_${i}`,
        text: `Long investigative clue number ${i} linking smugglers beneath the northern vault to the ritual altar.`,
        source: 'town_npc',
        createdAt: new Date().toISOString(),
      })),
      decisions: Array.from({ length: 6 }, (_, i) => ({
        id: `dec_${i}`,
        roomName: `Story Hall ${i}`,
        title: `Dilemma ${i}`,
        chosenLabel: `Choice ${i}`,
        consequence: 'A ripple echoed through the crypt.',
        timestamp: new Date().toISOString(),
      })),
      chronicle: Array.from({ length: 20 }, (_, i) => ({
        id: `ch_${i}`,
        timestamp: new Date().toISOString(),
        kind: 'clue',
        title: `Entry ${i}`,
        summary: 'Verbose historical summary text that should not blow up local num_ctx.',
      })),
      unlockedRelics: ['relic_t1_crimson_edge'],
      specialQuests: [],
    };

    const summary = buildCompactStorySummary(
      storyState,
      graph,
      'Bound by blood-red runes, the heroes swore an oath inside the Crimson Hearth tavern at midnight to shatter the encroaching blight.',
    );
    expect(summary.length).toBeGreaterThan(80);
    expect(summary.length).toBeLessThanOrEqual(950);
    expect(summary).toContain('Malakor');
    expect(summary).toContain('Trail 2/3');
  });

  it('parses optional dilemma blocks inside dungeon blueprints', () => {
    const raw = JSON.stringify({
      title: 'Hall of Echoes',
      storyline: 'Echoes of an ancient pact.',
      questObjective: 'End the pact.',
      dungeonLore: 'A buried sanctuary.',
      rooms: [
        {
          id: 'room_1',
          name: 'Whisper Shrine',
          transitionStory: 'Lanterns dim.',
          description: 'Carvings glow softly.',
          storyBeat: 'A warning from past Rune Masters.',
          dilemma: {
            title: 'The Bound Keeper',
            prompt: 'Free the keeper or siphon its rune?',
            choices: [
              { id: 'free', label: 'Free Keeper', summary: '+25% HP & MP', effectTag: 'heal' },
              { id: 'siphon', label: 'Siphon Rune', summary: '+35g/tier, anger Nemesis', effectTag: 'nemesis_anger' },
            ],
          },
        },
      ],
    });
    const parsed = parseDungeonBlueprintJson(raw);
    expect(parsed?.rooms[0]?.dilemma?.choices).toHaveLength(2);
    expect(parsed?.rooms[0]?.dilemma?.choices[1]?.effectTag).toBe('nemesis_anger');
  });

  it('sanitizes malformed Town NPC outcomes and validates schema', () => {
    const clean = sanitizeTownNpcJson({
      reply: 'Keep your voice down—the Ash-Binder pays well for loose tongues.',
      outcome: 'invalid_outcome',
      biomeId: 'lava_vault',
      advancesNemesis: true,
    });
    const validated = TownNpcResponseSchema.safeParse(clean);
    expect(validated.success).toBe(true);
    if (validated.success) {
      expect(validated.data.outcome).toBe('none');
      expect(validated.data.biomeId).toBe('lava_vault');
    }
  });
});
