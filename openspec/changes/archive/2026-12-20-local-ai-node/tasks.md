# Tasks

## 1. Shared DM Prompts & Schemas Extraction

- [x] 1.1 Create `server/src/ai/dmPrompts.ts` extracting `DM_JSON_SCHEMA`, `BLUEPRINT_JSON_SCHEMA`, `DungeonBlueprintSchema`, `DM_SYSTEM_INSTRUCTION`, `truncateStr`, `sanitizeDmJson`, `extractJsonText`, and prompt builders (`buildOriginStoryPrompt`, `buildRecapPrompt`, `buildDungeonBlueprintPrompt`, `buildExplorationUserPrompt`) from `server/src/ai/geminiProvider.ts`, and update `geminiProvider.ts` to import them; verify existing `server/src/ai/__tests__/geminiProvider.test.ts` passes unchanged with `npx vitest run server/src/ai/__tests__/geminiProvider.test.ts`.

## 2. Dedicated AI Node Local LLM Adapter

- [x] 2.1 Implement `server/src/ai/localLlmProvider.ts` supporting Ollama native `/api/chat` (`qwen3.5:9b`, `think: false`, `stream: false`, `keep_alive: -1`, `options: { num_ctx: 2048 | 4096 }`, JSON schema `format`) and `LOCAL_LLM_PROTOCOL=openai` (`/v1/chat/completions`), optional `Authorization: Bearer <AI_NODE_API_KEY>`, strict timeouts (`5s` interactive / `20s` blueprint / `10s` origin & recap), 1 retry on malformed JSON, and a `30s` unreachable circuit breaker; verify with a new `server/src/ai/__tests__/localLlmProvider.test.ts` covering both protocols, Bearer auth, malformed JSON retry, timeout, and circuit-breaker cooldown.

## 3. Pluggable TTS & STT Providers with Shared Resilience

- [x] 3.1 Implement `server/src/ai/ttsProviders.ts` with `ResilientTtsProvider` (40-entry bounded LRU cache, `5s` timeout, `60s` rate-limit/offline breaker) plus concrete backends for `local` (Kokoro-82M OpenAI-compat `/v1/audio/speech`), `elevenlabs` (`eleven_flash_v2_5`), `gcp` (Cloud TTS via API key or `firebase-admin` ADC), `gemini` delegate, and `browser` (`{ audioBase64: '', mimeType: 'audio/wav' }`); verify with `server/src/ai/__tests__/ttsProviders.test.ts` covering caching, eviction, 429/offline cooldown, Bearer/key headers, and every backend contract.
- [x] 3.2 Implement `server/src/ai/sttProviders.ts` with `local` (Faster-Whisper multipart `FormData` + `Blob` to `/v1/audio/transcriptions`, stripping `;codecs=...`), `gemini` delegate, `mock`, and optional `STT_FALLBACK=gemini`; verify with `server/src/ai/__tests__/sttProviders.test.ts` covering multipart upload fields, Bearer header, codec stripping, and fallback behavior.

## 4. Composite Provider, Env Factory, Server Wiring & `/health` Diagnostics

- [x] 4.1 Extend `AiDmProvider` in `server/src/ai/aiDmProvider.ts` with optional `AiHealthInfo` and `getHealthInfo?()`, implement `server/src/ai/compositeProvider.ts` (LLM primary → fallback → deterministic fallback; portraits via Gemini or SVG fallback; TTS/STT delegation; cached `10s` AI Node reachability probe) and `server/src/ai/providerFactory.ts` resolving `AI_MODE` + per-modality env overrides; verify with `server/src/ai/__tests__/providerFactory.test.ts` covering backward compatibility (`mock`, `gemini`), `local` + `hybrid` defaults, explicit overrides, and seamless Gemini failover.
- [x] 4.2 Wire `createAiDmProviderFromEnv()` in `server/src/index.ts` (logging active provider matrix without secrets) and expose sanitized `ai` status inside `GET /health` in `server/src/app.ts`; extend `server/src/__tests__/health.test.ts` to assert `ai` fields are returned without leaking keys or tokens.

## 5. Containerized AI Node Stack & Environment Documentation

- [x] 5.1 Create `ai-node/docker-compose.yml` (GPU stack: `ollama` with `OLLAMA_NUM_PARALLEL=4`, `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_KEEP_ALIVE=-1`, `kokoro-tts`, `whisper-stt`, and `caddy` Bearer-auth proxy with no host ports exposed on backend services), `ai-node/docker-compose.cpu.yml` (local CPU dev override), `ai-node/Caddyfile` (`/healthz`, `/llm/*`, `/tts/*`, `/stt/*`), `ai-node/.env.example`, and `ai-node/README.md` covering local dev and GCP L4 VM + Cloud Run Direct VPC Egress; verify YAML/Caddyfile structure (and `docker compose config` if Docker CLI is installed).
- [x] 5.2 Update root `.env.example` to document `AI_MODE`, `LLM_PROVIDER`, `LLM_FALLBACK`, `TTS_PROVIDER`, `STT_PROVIDER`, `STT_FALLBACK`, `AI_NODE_URL`, `AI_NODE_API_KEY`, `LOCAL_LLM_*`, `LOCAL_TTS_*`, `LOCAL_STT_*`, `ELEVENLABS_*`, and `GCP_TTS_*` variables with safe empty placeholders; verify no real secrets are committed.

## 6. Full Workspace Verification

- [x] 6.1 Run full workspace checks (`npm run typecheck; npm run lint; npm run build; npm test`) and verify every command exits `0` with zero errors.
