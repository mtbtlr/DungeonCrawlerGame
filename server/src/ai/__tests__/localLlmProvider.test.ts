import { describe, expect, it, vi } from 'vitest';
import { createSeededRng, generateDungeonGraph } from '@dungeon/shared';
import { LocalLlmProvider } from '../localLlmProvider.js';

function makeExplorationInput() {
  const room = generateDungeonGraph(30, 'normal', createSeededRng(1), 2).rooms['room_1']!;
  return {
    room,
    difficulty: 'normal' as const,
    bossSteeringActive: false,
    lead: {
      characterId: 'c1',
      characterName: 'Aria',
      source: 'text' as const,
      text: 'I inspect the brazier.',
    },
    characters: [
      { id: 'c1', name: 'Aria', raceId: 'elf' as const, classId: 'ranger' as const, currentHp: 28, maxHp: 28 },
    ],
    recentLog: [],
  };
}

describe('LocalLlmProvider', () => {
  it('sends Ollama native /api/chat payload with think:false, bounded num_ctx, JSON format, and Bearer auth', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              narration: 'Warm embers reveal a scratched glyph behind the iron bowl.',
              effects: [],
            }),
          },
        }),
        { status: 200 },
      ),
    );
    const provider = new LocalLlmProvider({
      baseUrl: 'http://localhost:8090/llm/',
      protocol: 'ollama',
      model: 'qwen3.5:9b',
      apiKey: 'secret-node-token',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await provider.resolveExploration(makeExplorationInput());
    expect(res.narration).toContain('Warm embers');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:8090/llm/api/chat');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-node-token');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('qwen3.5:9b');
    expect(body.think).toBe(false);
    expect(body.stream).toBe(false);
    expect(body.keep_alive).toBe(-1);
    expect(body.options).toEqual({ num_ctx: 4096 });
    expect(body.format).toBeDefined();

    // Blueprint uses num_ctx: 4096
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              title: 'Obsidian Crypt',
              storyline: 'A cursed hall awaits.',
              questObjective: 'End the lich.',
              dungeonLore: 'Built by fallen kings.',
              rooms: [
                {
                  id: 'room_1',
                  name: 'Entry',
                  transitionStory: 'Stone groans open.',
                  description: 'Cold mist curls across the flagstones.',
                },
              ],
            }),
          },
        }),
        { status: 200 },
      ),
    );
    const bp = await provider.generateDungeonBlueprint({
      partyName: 'Vanguard',
      difficulty: 'normal',
      durationMinutes: 30,
      characters: [{ name: 'Aria', raceId: 'elf', classId: 'ranger' }],
      rooms: [{ id: 'room_1', roomType: 'entry', monsterIds: ['goblin_scout'], props: [] }],
    });
    expect(bp?.title).toBe('Obsidian Crypt');
    const bpBody = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
    expect(bpBody.options).toEqual({ num_ctx: 4096 });
  });

  it('supports OpenAI-compatible /v1/chat/completions protocol', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  narration: 'The bronze latch clicks free.',
                  effects: [],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const provider = new LocalLlmProvider({
      baseUrl: 'http://localhost:8000',
      protocol: 'openai',
      model: 'Qwen/Qwen3.5-9B',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await provider.resolveExploration(makeExplorationInput());
    expect(res.narration).toBe('The bronze latch clicks free.');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:8000/v1/chat/completions');
    const body = JSON.parse(String(init.body));
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(body.response_format.type).toBe('json_schema');
  });

  it('retries once on malformed JSON and succeeds on second attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: { content: 'not valid json {{{' } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: {
              content: JSON.stringify({ narration: 'Second try works!', effects: [] }),
            },
          }),
          { status: 200 },
        ),
      );
    const provider = new LocalLlmProvider({
      baseUrl: 'http://localhost:11434',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await provider.resolveExploration(makeExplorationInput());
    expect(res.narration).toBe('Second try works!');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('trips unreachable circuit breaker on timeout/5xx and respects throwOnFailure', async () => {
    const slowFetch = vi.fn().mockImplementation(() => new Promise(() => {}));
    const provider = new LocalLlmProvider({
      baseUrl: 'http://localhost:11434',
      interactiveTimeoutMs: 25,
      circuitCooldownMs: 60_000,
      throwOnFailure: true,
      fetchImpl: slowFetch as unknown as typeof fetch,
    });

    await expect(provider.resolveExploration(makeExplorationInput())).rejects.toThrow(/timed out/i);
    await expect(provider.resolveExploration(makeExplorationInput())).rejects.toThrow(/circuit breaker/i);
    expect(slowFetch).toHaveBeenCalledTimes(1);

    // 5xx also trips circuit breaker and returns deterministic fallback when throwOnFailure=false
    const errFetch = vi.fn().mockResolvedValue(new Response('boom', { status: 503 }));
    const fallbackProvider = new LocalLlmProvider({
      baseUrl: 'http://localhost:11434',
      circuitCooldownMs: 60_000,
      throwOnFailure: false,
      fetchImpl: errFetch as unknown as typeof fetch,
    });
    const fb = await fallbackProvider.resolveExploration(makeExplorationInput());
    expect(fb.narration).toContain('Aria');
    await fallbackProvider.resolveExploration(makeExplorationInput());
    expect(errFetch).toHaveBeenCalledTimes(1);
  });

  it('warms up Ollama with matching numCtx, keep_alive:-1, num_predict:1 and never trips circuit breaker on failure', async () => {
    const okFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: { content: 'ok' } }), { status: 200 }),
    );
    const provider = new LocalLlmProvider({
      baseUrl: 'http://localhost:11434',
      model: 'qwen3.5:9b',
      numCtx: 4096,
      fetchImpl: okFetch as unknown as typeof fetch,
    });
    expect(await provider.warmup(5000)).toBe(true);
    const [url, init] = okFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/api/chat');
    const body = JSON.parse(String(init.body));
    expect(body.think).toBe(false);
    expect(body.keep_alive).toBe(-1);
    expect(body.options).toEqual({ num_ctx: 4096, num_predict: 1 });

    // Failure during warmup returns false without tripping circuit breaker for later requests
    const failThenOkFetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('still booting'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: { content: JSON.stringify({ narration: 'Ready now!', effects: [] }) },
          }),
          { status: 200 },
        ),
      );
    const resilient = new LocalLlmProvider({
      baseUrl: 'http://localhost:11434',
      numCtx: 4096,
      circuitCooldownMs: 60_000,
      fetchImpl: failThenOkFetch as unknown as typeof fetch,
    });
    expect(await resilient.warmup(5000)).toBe(false);
    const res = await resilient.resolveExploration(makeExplorationInput());
    expect(res.narration).toBe('Ready now!');
    expect(failThenOkFetch).toHaveBeenCalledTimes(2);
  });
});
