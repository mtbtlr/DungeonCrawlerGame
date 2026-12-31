import { AiDmResponseSchema, type AiDmResponse } from '@dungeon/shared';
import {
  buildFallbackNarration,
  buildFallbackOriginStory,
  buildFallbackRecap,
  buildFallbackTownNpcResponse,
  type DungeonBlueprintInput,
  type DungeonBlueprintResult,
  type ExplorationPromptInput,
  type OriginStoryInput,
  type RecapInput,
  type TownNpcPromptInput,
  type TownNpcResponse,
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

export type LocalLlmProtocol = 'ollama' | 'openai';

export interface LocalLlmOptions {
  baseUrl: string;
  protocol?: LocalLlmProtocol;
  model?: string;
  apiKey?: string;
  interactiveTimeoutMs?: number;
  blueprintTimeoutMs?: number;
  narrativeTimeoutMs?: number;
  numCtx?: number;
  circuitCooldownMs?: number;
  throwOnFailure?: boolean;
  fetchImpl?: typeof fetch;
}

export interface LlmTextBackend {
  generateOriginStory(input: OriginStoryInput): Promise<string>;
  generateRecap(input: RecapInput): Promise<string>;
  generateDungeonBlueprint(input: DungeonBlueprintInput): Promise<DungeonBlueprintResult | null>;
  resolveExploration(input: ExplorationPromptInput): Promise<AiDmResponse>;
  resolveTownNpc(input: TownNpcPromptInput): Promise<TownNpcResponse>;
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * Dedicated AI Node LLM adapter supporting:
 * - Ollama native `/api/chat` (`qwen3.5:9b`, `think: false`, grammar-constrained JSON `format`, bounded `num_ctx`, `keep_alive: -1`)
 * - OpenAI-compatible `/v1/chat/completions` (for future `vLLM` / `llama-server` migration)
 */
export class LocalLlmProvider implements LlmTextBackend {
  private readonly baseUrl: string;
  private readonly protocol: LocalLlmProtocol;
  private readonly model: string;
  private readonly apiKey?: string;
  private readonly interactiveTimeoutMs: number;
  private readonly blueprintTimeoutMs: number;
  private readonly narrativeTimeoutMs: number;
  private readonly numCtx: number;
  private readonly circuitCooldownMs: number;
  private readonly throwOnFailure: boolean;
  private readonly fetchImpl: typeof fetch;
  private offlineUntilMs = 0;

  constructor(options: LocalLlmOptions) {
    this.baseUrl = trimTrailingSlash(options.baseUrl);
    this.protocol = options.protocol ?? 'ollama';
    this.model = options.model ?? 'qwen3.5:9b';
    this.apiKey = options.apiKey?.trim() || undefined;
    this.interactiveTimeoutMs = options.interactiveTimeoutMs ?? 5000;
    this.blueprintTimeoutMs = options.blueprintTimeoutMs ?? 20_000;
    this.narrativeTimeoutMs = options.narrativeTimeoutMs ?? 10_000;
    this.numCtx = options.numCtx ?? 4096;
    this.circuitCooldownMs = options.circuitCooldownMs ?? 30_000;
    this.throwOnFailure = options.throwOnFailure ?? false;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  private ensureCircuitOpen(): void {
    if (Date.now() < this.offlineUntilMs) {
      throw new Error('Local AI Node circuit breaker active');
    }
  }

  private tripCircuit(reason: string): void {
    this.offlineUntilMs = Date.now() + this.circuitCooldownMs;
    console.warn(
      `[local-llm] AI Node unreachable (${reason.slice(0, 120)}); cooling down ${Math.round(this.circuitCooldownMs / 1000)}s.`,
    );
  }

  private async chat(params: {
    systemInstruction: string;
    userPrompt: string;
    timeoutMs: number;
    numCtx: number;
    jsonSchema?: Record<string, unknown>;
    schemaName?: string;
  }): Promise<string> {
    this.ensureCircuitOpen();

    const isOllama = this.protocol === 'ollama';
    const url = isOllama
      ? `${this.baseUrl}/api/chat`
      : `${this.baseUrl}/v1/chat/completions`;

    const messages = [
      { role: 'system', content: params.systemInstruction },
      { role: 'user', content: params.userPrompt },
    ];

    const body = isOllama
      ? {
          model: this.model,
          messages,
          think: false,
          stream: false,
          keep_alive: -1,
          options: { num_ctx: params.numCtx },
          ...(params.jsonSchema ? { format: params.jsonSchema } : {}),
        }
      : {
          model: this.model,
          messages,
          stream: false,
          chat_template_kwargs: { enable_thinking: false },
          ...(params.jsonSchema
            ? {
                response_format: {
                  type: 'json_schema',
                  json_schema: {
                    name: params.schemaName ?? 'rune_masters_response',
                    schema: params.jsonSchema,
                  },
                },
              }
            : {}),
        };

    const controller = new AbortController();
    let res: Response;
    try {
      res = await withTimeout(
        this.fetchImpl(url, {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify(body),
          signal: controller.signal,
        }),
        params.timeoutMs,
        'Local AI Node request timed out',
      );
    } catch (err) {
      controller.abort();
      const msg = err instanceof Error ? err.message : String(err);
      this.tripCircuit(msg);
      throw err;
    }

    if (!res.ok) {
      const msg = `HTTP ${res.status} from ${url}`;
      if (res.status >= 500 || res.status === 429) {
        this.tripCircuit(msg);
      }
      throw new Error(msg);
    }

    const data = (await res.json()) as {
      message?: { content?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = isOllama
      ? data.message?.content
      : data.choices?.[0]?.message?.content;

    return content?.trim() ?? '';
  }

  async generateOriginStory(input: OriginStoryInput): Promise<string> {
    try {
      const text = await this.chat({
        systemInstruction: ORIGIN_STORY_SYSTEM_INSTRUCTION,
        userPrompt: buildOriginStoryPrompt(input),
        timeoutMs: this.narrativeTimeoutMs,
        numCtx: this.numCtx,
      });
      if (text.length > 0) return text;
      throw new Error('Local AI Node returned empty origin story');
    } catch (err) {
      if (this.throwOnFailure) throw err;
      return buildFallbackOriginStory(input);
    }
  }

  async generateRecap(input: RecapInput): Promise<string> {
    try {
      const text = await this.chat({
        systemInstruction: RECAP_SYSTEM_INSTRUCTION,
        userPrompt: buildRecapPrompt(input),
        timeoutMs: this.narrativeTimeoutMs,
        numCtx: this.numCtx,
      });
      if (text.length > 0) return text;
      throw new Error('Local AI Node returned empty recap');
    } catch (err) {
      if (this.throwOnFailure) throw err;
      return buildFallbackRecap(input);
    }
  }

  async generateDungeonBlueprint(
    input: DungeonBlueprintInput,
  ): Promise<DungeonBlueprintResult | null> {
    try {
      const raw = await this.chat({
        systemInstruction: BLUEPRINT_SYSTEM_INSTRUCTION,
        userPrompt: buildDungeonBlueprintPrompt(input),
        timeoutMs: this.blueprintTimeoutMs,
        numCtx: this.numCtx,
        jsonSchema: BLUEPRINT_JSON_SCHEMA,
        schemaName: 'dungeon_blueprint',
      });
      if (!raw) {
        if (this.throwOnFailure) throw new Error('Local AI Node returned empty blueprint');
        return null;
      }
      const parsed = parseDungeonBlueprintJson(raw);
      if (!parsed && this.throwOnFailure) {
        throw new Error('Local AI Node blueprint failed schema validation');
      }
      return parsed;
    } catch (err) {
      if (this.throwOnFailure) throw err;
      return null;
    }
  }

  async resolveExploration(input: ExplorationPromptInput): Promise<AiDmResponse> {
    const userPrompt = buildExplorationUserPrompt(input);
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await this.chat({
          systemInstruction:
            attempt === 0
              ? DM_SYSTEM_INSTRUCTION
              : `${DM_SYSTEM_INSTRUCTION}\nPREVIOUS OUTPUT WAS INVALID JSON. Return strictly valid JSON.`,
          userPrompt,
          timeoutMs: this.interactiveTimeoutMs,
          numCtx: this.numCtx,
          jsonSchema: DM_JSON_SCHEMA,
          schemaName: 'dm_exploration_response',
        });

        if (!raw) {
          lastError = new Error('Local AI Node returned empty exploration output');
          continue;
        }
        const parsedJson = sanitizeDmJson(JSON.parse(extractJsonText(raw)));
        const validated = AiDmResponseSchema.safeParse(parsedJson);
        if (validated.success) {
          return validated.data;
        }
        lastError = new Error('Local AI Node exploration response failed schema validation');
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        // Do NOT retry when timed out or circuit breaker is open
        if (/timed out|circuit breaker|HTTP 5/i.test(msg)) {
          break;
        }
      }
    }

    if (this.throwOnFailure) {
      throw lastError instanceof Error
        ? lastError
        : new Error(String(lastError ?? 'Local AI Node failed'));
    }
    return buildFallbackNarration(input);
  }

  async resolveTownNpc(input: TownNpcPromptInput): Promise<TownNpcResponse> {
    const userPrompt = buildTownNpcPrompt(input);
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await this.chat({
          systemInstruction:
            attempt === 0
              ? TOWN_NPC_SYSTEM_INSTRUCTION
              : `${TOWN_NPC_SYSTEM_INSTRUCTION}\nPREVIOUS OUTPUT WAS INVALID JSON. Return strictly valid JSON.`,
          userPrompt,
          timeoutMs: this.interactiveTimeoutMs,
          numCtx: this.numCtx,
          jsonSchema: TOWN_NPC_JSON_SCHEMA,
          schemaName: 'town_npc_response',
        });
        if (!raw) {
          lastError = new Error('Local AI Node returned empty town NPC output');
          continue;
        }
        const validated = TownNpcResponseSchema.safeParse(
          sanitizeTownNpcJson(JSON.parse(extractJsonText(raw))),
        );
        if (validated.success) {
          return validated.data;
        }
        lastError = new Error('Local AI Node town NPC response failed schema validation');
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (/timed out|circuit breaker|HTTP 5/i.test(msg)) {
          break;
        }
      }
    }

    if (this.throwOnFailure) {
      throw lastError instanceof Error
        ? lastError
        : new Error(String(lastError ?? 'Local AI Node town NPC failed'));
    }
    return buildFallbackTownNpcResponse(input);
  }

  /**
   * Non-blocking startup warm-up that loads and pins the model with the exact `numCtx` used at runtime
   * so Ollama never aborts cold loads or reloads due to mismatched context sizes.
   * Never trips the circuit breaker on failure.
   */
  async warmup(timeoutMs = 60_000): Promise<boolean> {
    const isOllama = this.protocol === 'ollama';
    const url = isOllama
      ? `${this.baseUrl}/api/chat`
      : `${this.baseUrl}/v1/chat/completions`;
    const body = isOllama
      ? {
          model: this.model,
          messages: [{ role: 'user', content: 'ready' }],
          think: false,
          stream: false,
          keep_alive: -1,
          options: { num_ctx: this.numCtx, num_predict: 1 },
        }
      : {
          model: this.model,
          messages: [{ role: 'user', content: 'ready' }],
          stream: false,
          max_tokens: 1,
          chat_template_kwargs: { enable_thinking: false },
        };

    const startedAt = Date.now();
    const controller = new AbortController();
    try {
      const res = await withTimeout(
        this.fetchImpl(url, {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify(body),
          signal: controller.signal,
        }),
        timeoutMs,
        'Local AI Node warm-up timed out',
      );
      if (!res.ok) {
        console.warn(`[local-llm] Warm-up skipped (HTTP ${res.status} from ${url})`);
        return false;
      }
      console.log(
        `[local-llm] Model ${this.model} warmed & pinned (num_ctx=${this.numCtx}) in ${Date.now() - startedAt}ms`,
      );
      return true;
    } catch (err) {
      controller.abort();
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[local-llm] Warm-up skipped (${msg.slice(0, 120)})`);
      return false;
    }
  }

  async checkReachable(timeoutMs = 1500): Promise<boolean> {
    const probeUrl =
      this.protocol === 'ollama'
        ? `${this.baseUrl}/api/tags`
        : `${this.baseUrl}/v1/models`;
    const controller = new AbortController();
    try {
      const res = await withTimeout(
        this.fetchImpl(probeUrl, {
          method: 'GET',
          headers: this.buildHeaders(),
          signal: controller.signal,
        }),
        timeoutMs,
        'AI Node health probe timed out',
      );
      return res.ok;
    } catch {
      controller.abort();
      return false;
    }
  }
}
