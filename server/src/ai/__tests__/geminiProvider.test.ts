import { describe, expect, it, vi } from 'vitest';
import { createSeededRng, generateDungeonGraph } from '@dungeon/shared';
import { GeminiAiDmProvider, type InteractionsClientLike } from '../geminiProvider.js';
import type { ExplorationPromptInput } from '../aiDmProvider.js';

function makeExplorationInput(): ExplorationPromptInput {
  const room = generateDungeonGraph(30, 'normal', createSeededRng(1), 2).rooms['room_1']!;
  return {
    room,
    difficulty: 'normal',
    bossSteeringActive: false,
    lead: {
      characterId: 'c1',
      characterName: 'Aria',
      source: 'voice',
      text: 'I inspect the brazier',
    },
    characters: [
      { id: 'c1', name: 'Aria', raceId: 'elf', classId: 'ranger', currentHp: 28, maxHp: 28 },
    ],
    recentLog: [],
  };
}

describe('GeminiAiDmProvider', () => {
  it('parses valid structured JSON responses', async () => {
    const client: InteractionsClientLike = {
      interactions: {
        create: vi.fn().mockResolvedValue({
          output_text: JSON.stringify({
            narration: 'Embers crackle revealing a hidden rune.',
            effects: [{ type: 'grantGold', amount: 10 }],
          }),
        }),
      },
    };
    const provider = new GeminiAiDmProvider({ client, betaClient: client });
    const res = await provider.resolveExploration(makeExplorationInput());
    expect(res.narration).toBe('Embers crackle revealing a hidden rune.');
    expect(res.effects).toEqual([{ type: 'grantGold', amount: 10 }]);
  });

  it('retries once on malformed JSON and succeeds on second attempt', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({ output_text: 'not valid json {{{' })
      .mockResolvedValueOnce({
        output_text: JSON.stringify({
          narration: 'Fixed response on retry.',
          effects: [],
        }),
      });
    const client: InteractionsClientLike = { interactions: { create } };
    const provider = new GeminiAiDmProvider({ client, betaClient: client });
    const res = await provider.resolveExploration(makeExplorationInput());
    expect(create).toHaveBeenCalledTimes(2);
    expect(res.narration).toBe('Fixed response on retry.');
  });

  it('falls back deterministically after two malformed JSON responses', async () => {
    const create = vi.fn().mockResolvedValue({ output_text: '{bad' });
    const client: InteractionsClientLike = { interactions: { create } };
    const provider = new GeminiAiDmProvider({ client, betaClient: client });
    const res = await provider.resolveExploration(makeExplorationInput());
    expect(create).toHaveBeenCalledTimes(2);
    expect(res.narration).toContain('Aria');
    expect(res.effects).toEqual([]);
  });

  it('falls back to the next text model when the primary model returns 503 high demand', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error('503 high demand'))
      .mockResolvedValueOnce({ output_text: 'Live fallback model chronicle!' });
    const client: InteractionsClientLike = { interactions: { create } };
    const provider = new GeminiAiDmProvider({ client, betaClient: client });
    const story = await provider.generateOriginStory({
      partyName: 'Iron Blades',
      dungeonTitle: 'Weeping Crypt',
      difficulty: 'normal',
      characters: [{ name: 'Aria', raceId: 'elf', classId: 'ranger' }],
    });
    expect(story).toBe('Live fallback model chronicle!');
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0]?.[0]).toMatchObject({ model: 'gemini-3.5-flash-lite' });
    expect(create.mock.calls[1]?.[0]).toMatchObject({ model: 'gemini-4-hydrogen' });
  });

  it('falls back deterministically on timeout', async () => {
    const client: InteractionsClientLike = {
      interactions: {
        create: vi.fn().mockImplementation(
          () => new Promise(() => {
            // never resolves
          }),
        ),
      },
    };
    const provider = new GeminiAiDmProvider({ client, betaClient: client, timeoutMs: 25 });
    const res = await provider.resolveExploration(makeExplorationInput());
    expect(res.narration).toContain('Aria');
  });

  it('transcribes audio via gemini-transcribe-1 and synthesizes TTS via gemini-3.8-flash-lite-tts on v1beta', async () => {
    const v1Create = vi.fn();
    const betaCreate = vi
      .fn()
      .mockResolvedValueOnce({ output_text: 'I open the iron door.' })
      .mockResolvedValueOnce({
        output_audio: { data: 'AAAA', mime_type: 'audio/wav' },
      });
    const provider = new GeminiAiDmProvider({
      client: { interactions: { create: v1Create } },
      betaClient: { interactions: { create: betaCreate } },
    });

    const transcript = await provider.transcribeAudio('BBB', 'audio/webm;codecs=opus');
    expect(transcript).toBe('I open the iron door.');
    expect(betaCreate).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        model: 'gemini-transcribe-1',
        input: [{ type: 'audio', data: 'BBB', mime_type: 'audio/webm' }],
      }),
    );

    const audio = await provider.synthesizeSpeech('Welcome, heroes.');
    expect(audio).toEqual({ audioBase64: 'AAAA', mimeType: 'audio/wav' });
    expect(betaCreate).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        model: 'gemini-3.8-flash-lite-tts',
        response_format: { type: 'audio' },
      }),
    );
    expect(v1Create).not.toHaveBeenCalled();
    const ttsCallArg = betaCreate.mock.calls[1]?.[0] as Record<string, unknown>;
    expect(ttsCallArg).not.toHaveProperty('response_modalities');
  });

  it('sanitizes null optional fields and malformed effects without falling back', async () => {
    const create = vi.fn().mockResolvedValue({
      output_text: JSON.stringify({
        narration: 'You pry open the loose stone and uncover a pouch of silver.',
        skillCheck: null,
        triggerCombat: null,
        effects: [
          { type: 'grantGold', amount: 15 },
          { type: 'unknownHallucinatedEffect', foo: 'bar' },
        ],
      }),
    });
    const client: InteractionsClientLike = { interactions: { create } };
    const provider = new GeminiAiDmProvider({ client, betaClient: client });
    const res = await provider.resolveExploration(makeExplorationInput());
    expect(create).toHaveBeenCalledTimes(1);
    expect(res.narration).toBe('You pry open the loose stone and uncover a pouch of silver.');
    expect(res.skillCheck).toBeUndefined();
    expect(res.triggerCombat).toBeUndefined();
    expect(res.effects).toEqual([{ type: 'grantGold', amount: 15 }]);
  });

  it('generates AI dungeon blueprint JSON and character portrait via gemini-3.1-flash-lite-image with retry fallback', async () => {
    const blueprintCreate = vi.fn().mockResolvedValue({
      output_text: JSON.stringify({
        title: 'Sanctum of Scarlet Ash',
        storyline: 'Blood runes awaken ancient kings.',
        questObjective: 'Break the Scarlet Seal and rescue the captive sage.',
        dungeonLore: 'Built by exiled runemasters, this vault hides a cursed warlord.',
        rooms: [
          {
            id: 'room_1',
            name: 'Crimson Gate',
            transitionStory: 'Ash drifts down the stairwell as scarlet sigils flare.',
            description: 'Heat radiates from iron doors.',
          },
        ],
      }),
    });
    const imgCreate = vi.fn().mockResolvedValue({
      output_image: { data: 'IMGBASE64', mime_type: 'image/jpeg' },
    });

    const bpProvider = new GeminiAiDmProvider({
      client: { interactions: { create: blueprintCreate } },
      betaClient: { interactions: { create: blueprintCreate } },
    });
    const bp = await bpProvider.generateDungeonBlueprint({
      partyName: 'Rune Masters',
      difficulty: 'normal',
      durationMinutes: 30,
      characters: [{ name: 'Aria', raceId: 'elf', classId: 'ranger' }],
      rooms: [{ id: 'room_1', roomType: 'entry', monsterIds: ['goblin_scout'], props: [] }],
    });
    expect(bp?.title).toBe('Sanctum of Scarlet Ash');
    expect(bp?.questObjective).toContain('Scarlet Seal');
    expect(bp?.rooms[0]?.transitionStory).toContain('Ash drifts');

    const imgProvider = new GeminiAiDmProvider({
      client: { interactions: { create: imgCreate } },
      betaClient: { interactions: { create: imgCreate } },
    });
    const portrait = await imgProvider.generateCharacterPortrait({
      name: 'Aria',
      raceId: 'elf',
      classId: 'ranger',
      appearance: 'silver hair and crimson cloak',
    });
    expect(portrait.portraitDataUrl).toBe('data:image/jpeg;base64,IMGBASE64');
    expect(portrait.isFallback).toBe(false);
    expect(imgCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-3.1-flash-lite-image',
        response_format: { type: 'image', aspect_ratio: '1:1', image_size: '1K' },
      }),
    );
    const imgCallArg = imgCreate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(imgCallArg).not.toHaveProperty('response_modalities');

    // First image model fails -> retries gemini-nano-banana-2.1 and succeeds!
    const retryCreate = vi
      .fn()
      .mockRejectedValueOnce(new Error('400 unsupported'))
      .mockResolvedValueOnce({ output_image: { data: 'FALLBACKOK', mime_type: 'image/png' } });
    const retryProvider = new GeminiAiDmProvider({
      client: { interactions: { create: retryCreate } },
      betaClient: { interactions: { create: retryCreate } },
    });
    const retried = await retryProvider.generateCharacterPortrait({
      name: 'Bram',
      raceId: 'dwarf',
      classId: 'fighter',
      appearance: 'scarred beard',
    });
    expect(retried.isFallback).toBe(false);
    expect(retried.portraitDataUrl).toBe('data:image/png;base64,FALLBACKOK');
    const retryCallArg = retryCreate.mock.calls[1]?.[0] as Record<string, unknown>;
    expect(retryCallArg).toMatchObject({
      model: 'gemini-nano-banana-2.1',
      response_format: { type: 'image', aspect_ratio: '1:1' },
    });
    expect(retryCallArg).not.toHaveProperty('response_modalities');

    // Both fail -> returns isFallback: true with reason
    const failCreate = vi.fn().mockRejectedValue(new Error('quota exceeded'));
    const failProvider = new GeminiAiDmProvider({
      client: { interactions: { create: failCreate } },
      betaClient: { interactions: { create: failCreate } },
    });
    const fb = await failProvider.generateCharacterPortrait({
      name: 'Pip',
      raceId: 'halfling',
      classId: 'rogue',
      appearance: 'green hood',
    });
    expect(fb.isFallback).toBe(true);
    expect(fb.reason).toContain('quota exceeded');
  });

  it('generates an AI resume recap and falls back deterministically on timeout', async () => {
    const recapInput = {
      partyName: 'Iron Vanguard',
      dungeonTitle: 'Ash Citadel',
      currentRoomName: 'Obsidian Hall',
      status: 'exploring',
      campaignLog: ['Conquered Sunken Crypt'],
      recentLog: ['Defeated Skeleton Guard'],
      characters: [{ name: 'Aria', level: 6, classId: 'ranger', currentHp: 42, maxHp: 58 }],
    };

    const okProvider = new GeminiAiDmProvider({
      client: {
        interactions: {
          create: vi.fn().mockResolvedValue({
            output_text: 'Previously on Rune Masters... Aria stood victorious in Obsidian Hall!',
          }),
        },
      },
      betaClient: { interactions: { create: vi.fn() } },
    });
    const okRecap = await okProvider.generateRecap(recapInput);
    expect(okRecap).toContain('Previously on Rune Masters');
    expect(okRecap).toContain('Obsidian Hall');

    const slowProvider = new GeminiAiDmProvider({
      client: {
        interactions: {
          create: vi.fn().mockImplementation(() => new Promise(() => {})),
        },
      },
      betaClient: { interactions: { create: vi.fn() } },
      timeoutMs: 25,
    });
    const fbRecap = await slowProvider.generateRecap(recapInput);
    expect(fbRecap).toContain('Previously on Rune Masters');
    expect(fbRecap).toContain('Iron Vanguard');
  });

  it('caches TTS clips (bounded LRU), enforces fast TTS timeout, and trips 429 circuit breaker', async () => {
    const betaCreate = vi.fn().mockResolvedValue({
      output_audio: { data: 'QUJDRA==', mime_type: 'audio/wav' },
    });
    const provider = new GeminiAiDmProvider({
      client: { interactions: { create: vi.fn() } },
      betaClient: { interactions: { create: betaCreate } },
      maxTtsCacheEntries: 2,
      ttsTimeoutMs: 30,
      ttsRateLimitCooldownMs: 60_000,
    });

    const first = await provider.synthesizeSpeech('The crypt shivers.');
    const second = await provider.synthesizeSpeech('  The crypt shivers. ');
    expect(first.audioBase64).toBe('QUJDRA==');
    expect(second.audioBase64).toBe('QUJDRA==');
    expect(betaCreate).toHaveBeenCalledTimes(1); // Cache hit!

    // Evicts oldest when exceeding maxTtsCacheEntries = 2
    await provider.synthesizeSpeech('Second line.');
    await provider.synthesizeSpeech('Third line.');
    await provider.synthesizeSpeech('The crypt shivers.');
    expect(betaCreate).toHaveBeenCalledTimes(4);

    // 429 trips circuit breaker so next call fails fast with 0 network calls
    const rateBeta = vi.fn().mockRejectedValue(new Error('429 Rate limit exceeded'));
    const limited = new GeminiAiDmProvider({
      client: { interactions: { create: vi.fn() } },
      betaClient: { interactions: { create: rateBeta } },
      ttsRateLimitCooldownMs: 60_000,
    });
    await expect(limited.synthesizeSpeech('Hello')).rejects.toThrow(/429/);
    await expect(limited.synthesizeSpeech('World')).rejects.toThrow(/cooldown/i);
    expect(rateBeta).toHaveBeenCalledTimes(1);

    // Slow TTS hits fast ttsTimeoutMs
    const slowBeta = vi.fn().mockImplementation(() => new Promise(() => {}));
    const slowTts = new GeminiAiDmProvider({
      client: { interactions: { create: vi.fn() } },
      betaClient: { interactions: { create: slowBeta } },
      ttsTimeoutMs: 25,
    });
    await expect(slowTts.synthesizeSpeech('Slow line')).rejects.toThrow(/timed out/i);
  });
});
