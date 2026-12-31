# Design

## Context

See `proposal.md` for motivation and scope. Relevant codebase constraints:

- All AI calls across `server/` route through the `AiDmProvider` interface (`server/src/ai/aiDmProvider.ts`) injected into `RoomManager`, `ExplorationController`, and `TownController`.
- `server/src/ai/geminiProvider.ts` currently holds both Gemini SDK wiring and the canonical `DM_JSON_SCHEMA`, `BLUEPRINT_JSON_SCHEMA`, `DungeonBlueprintSchema`, `DM_SYSTEM_INSTRUCTION`, and `sanitizeDmJson`, plus a TTS cache/timeout/429 circuit breaker added earlier.
- `server/src/index.ts` currently switches on `AI_MODE` (`mock | gemini`).
- `server/src/app.ts` exposes `GET /health` returning `{ status: 'ok', service: 'runemasters' }`.
- `server/package.json` runs on Node 22 with `firebase-admin` already installed (providing GCP Application Default Credentials on Cloud Run without adding new npm packages).
- The game server deploys on **Cloud Run** in production and runs locally in dev; the **AI Node** runs on a **GCP GPU VM (L4)** inside the same VPC in production and on Docker Compose (GPU or CPU override) in local dev.

## Goals / Non-Goals

**Goals:**
- Decouple LLM text, LLM fallback, TTS output, and STT input into clean, independently configurable adapters behind `AiDmProvider`.
- Extract shared prompts/schemas so local Qwen3.5 and cloud Gemini behave identically and validate against the same Zod schema.
- Default AI Node mode to `local` Kokoro-82M TTS and `local` Faster-Whisper STT while supporting ElevenLabs, GCP Cloud TTS, Gemini, and browser speech with zero extra npm dependencies.
- Keep port `11434` (Ollama), `8880` (Kokoro), and `8000` (Whisper) strictly private behind a Bearer-authenticated Caddy proxy in Docker Compose.
- Guarantee zero breaking changes for existing `AI_MODE=mock` and `AI_MODE=gemini` configurations.

**Non-Goals:**
- Running image/portrait generation locally (portraits remain pre-generated assets / optional Gemini fallback).
- Exposing the AI Node directly to web clients or the public internet.
- Replacing existing `firebase-admin` or adding heavyweight Python/Rust sidecars inside the Node game server container.
- Rewriting client Socket.IO event payloads (TTS audio continues flowing as `{ id, text, audioBase64, mimeType }`).

## Decisions

### 1. Provider Resolution Precedence (`server/src/ai/providerFactory.ts`)
Resolution stays strictly backward-compatible with `AI_MODE`, with per-modality overrides always winning:

| Env Var | `AI_MODE=mock` (default) | `AI_MODE=gemini` | `AI_MODE=local` | `AI_MODE=hybrid` |
| --- | --- | --- | --- | --- |
| `LLM_PROVIDER` | `mock` | `gemini` | `local` | `local` |
| `LLM_FALLBACK` | `none` | `none` | `gemini` if `GEMINI_API_KEY` else `none` | `gemini` if `GEMINI_API_KEY` else `none` |
| `TTS_PROVIDER` | `browser` | `gemini` | `local` | `gemini` |
| `STT_PROVIDER` | `mock` | `gemini` | `local` | `gemini` |
| `STT_FALLBACK` | `none` | `none` | `gemini` if `GEMINI_API_KEY` else `none` | `none` |

Each modality (`LLM_PROVIDER`, `LLM_FALLBACK`, `TTS_PROVIDER`, `STT_PROVIDER`, `STT_FALLBACK`) can be explicitly overridden regardless of `AI_MODE` (e.g., `AI_MODE=local` + `TTS_PROVIDER=elevenlabs`).

### 2. Shared Prompts & Schemas (`server/src/ai/dmPrompts.ts`)
Extract from `geminiProvider.ts` without changing behavior:
- `DM_JSON_SCHEMA`, `BLUEPRINT_JSON_SCHEMA`, `DungeonBlueprintSchema`, `DM_SYSTEM_INSTRUCTION`
- `truncateStr`, `sanitizeDmJson`, `extractJsonText`
- `buildOriginStoryPrompt`, `buildRecapPrompt`, `buildDungeonBlueprintPrompt`, `buildExplorationUserPrompt`

Both `GeminiAiDmProvider` and `LocalLlmProvider` import these directly so prompt or schema refinements stay single-source-of-truth.

### 3. Local LLM Adapter (`server/src/ai/localLlmProvider.ts`)
- **Base URL resolution**: `LOCAL_LLM_URL` (e.g., `http://localhost:11434`) overrides unified `AI_NODE_URL` (`${trimSlash(AI_NODE_URL)}/llm`).
- **Headers**: Always sends `Content-Type: application/json`; attaches `Authorization: Bearer ${AI_NODE_API_KEY}` when set.
- **Ollama protocol (`LOCAL_LLM_PROTOCOL=ollama`, default)**:
  - Calls `POST <baseUrl>/api/chat` with:
    - `model`: `LOCAL_LLM_MODEL` (default `qwen3.5:9b`)
    - `think: false` (prevents Qwen3.5 reasoning tokens from burning latency)
    - `stream: false`
    - `keep_alive: -1`
    - `options: { num_ctx: 2048 }` for `resolveExploration` / `generateOriginStory` / `generateRecap`; `{ num_ctx: 4096 }` for `generateDungeonBlueprint`
    - `format`: `DM_JSON_SCHEMA` / `BLUEPRINT_JSON_SCHEMA` when structured JSON is required
  - Reads `data.message?.content`.
- **OpenAI-compatible protocol (`LOCAL_LLM_PROTOCOL=openai`)**:
  - Calls `POST <baseUrl>/v1/chat/completions` with `model`, `messages`, `chat_template_kwargs: { enable_thinking: false }`, and `response_format: { type: 'json_schema', json_schema: { name, schema } }` (falling back cleanly to plain JSON parsing for servers that ignore `json_schema`).
  - Reads `data.choices?.[0]?.message?.content`.
- **Timeouts & Circuit Breaker**:
  - Interactive `resolveExploration`: `LOCAL_LLM_TIMEOUT_MS` (default `5000ms`), retry once on JSON parse/Zod failure (unless timed out).
  - One-time `generateDungeonBlueprint`: `LOCAL_BLUEPRINT_TIMEOUT_MS` (default `20000ms`).
  - `generateOriginStory` / `generateRecap`: `10000ms`.
  - Unreachable circuit breaker: network error, `5xx`, or timeout sets `offlineUntilMs = Date.now() + 30_000` so subsequent calls fail over in `0ms` to `LLM_FALLBACK=gemini` (or deterministic fallback) until cooldown expires.

**Alternative considered:** Running `node-llama-cpp` directly inside the Cloud Run container. Rejected because Cloud Run lacks persistent GPU VRAM for low-latency Qwen3.5 concurrency and bundling multi-GB weights would bloat image cold starts.

### 4. Pluggable TTS & Shared `ResilientTtsProvider` (`server/src/ai/ttsProviders.ts`)
Wrap **every** remote TTS backend in one `ResilientTtsProvider` (migrating the LRU cache/timeout/429 breaker design already proven in `geminiProvider.ts`):
- Bounded LRU cache (`40` entries, normalized `text.trim()` key)
- Strict `TTS_TIMEOUT_MS` (default `5000ms`)
- `60_000ms` cooldown on `429`/rate-limit/quota or unreachable network errors
- On any failure/cooldown, logs a concise warning and returns `{ audioBase64: '', mimeType: 'audio/wav' }` (or throws to let `ExplorationController.speakNarration` emit empty audio for TV browser `speechSynthesis` fallback — keeping `synthesizeSpeech` throwing on failure or returning empty cleanly so callers behave consistently; `ResilientTtsProvider` throws on upstream error with cache + breaker handled inside it, matching `geminiProvider.test.ts` expectations, while `ExplorationController` converts errors to empty audio fallback!).

Concrete TTS backends:
1. **`local` (Kokoro-82M, default in AI Node mode)**:
   - `POST <LOCAL_TTS_URL || AI_NODE_URL/tts>/v1/audio/speech`
   - Body: `{ model: LOCAL_TTS_MODEL || 'kokoro', input: text, voice: LOCAL_TTS_VOICE || 'bm_george', response_format: 'mp3' }`
   - Optional `Authorization: Bearer ${AI_NODE_API_KEY}` header; returns `{ audioBase64, mimeType: 'audio/mpeg' }`.
2. **`elevenlabs`**:
   - `POST https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}` (`ELEVENLABS_VOICE_ID` default: `'JBFqnCBsd6RMkjVDRZzb'` or configured env)
   - Header: `xi-api-key: ${ELEVENLABS_API_KEY}`, `Accept: audio/mpeg`
   - Body: `{ text, model_id: ELEVENLABS_MODEL || 'eleven_flash_v2_5' }`
   - Returns `{ audioBase64, mimeType: 'audio/mpeg' }`.
3. **`gcp`**:
   - `POST https://texttospeech.googleapis.com/v1/text:synthesize`
   - Auth: if `GCP_TTS_API_KEY` is set, append `?key=...`; otherwise fetch short-lived OAuth bearer token using `firebase-admin/app`'s `applicationDefault().getAccessToken()` (native on Cloud Run with zero new dependencies!).
   - Body: `{ input: { text }, voice: { languageCode: 'en-US', name: GCP_TTS_VOICE || 'en-US-Chirp3-HD-Charon' }, audioConfig: { audioEncoding: 'MP3' } }`
   - Returns `{ audioBase64: data.audioContent, mimeType: 'audio/mpeg' }`.
4. **`gemini`**: Delegates directly to `GeminiAiDmProvider.synthesizeSpeech`.
5. **`browser`**: Immediately returns `{ audioBase64: '', mimeType: 'audio/wav' }` (bypasses network and cache).

### 5. Pluggable STT Adapter (`server/src/ai/sttProviders.ts`)
1. **`local` (Faster-Whisper)**:
   - `POST <LOCAL_STT_URL || AI_NODE_URL/stt>/v1/audio/transcriptions`
   - Uses Node 22 built-in `FormData` and `Blob` (`file`, `model: LOCAL_STT_MODEL || 'Systran/faster-whisper-small'`, `language: 'en'`).
   - Strips `;codecs=...` from `mimeType` to derive a clean extension (`.webm`, `.wav`, `.mp4`).
   - Optional `Authorization: Bearer ${AI_NODE_API_KEY}` header; `STT_TIMEOUT_MS` default `8000ms`.
   - If `STT_FALLBACK=gemini` and Gemini is configured, automatically falls back on error/timeout.
2. **`gemini`**: Delegates to `GeminiAiDmProvider.transcribeAudio`.
3. **`mock`**: Returns deterministic mock transcript.

### 6. Composite Provider & Health Diagnostics
- `CompositeAiDmProvider` (`server/src/ai/compositeProvider.ts`) implements `AiDmProvider`:
  - LLM calls: `primaryLlm` → (on error) `fallbackLlm` → deterministic fallback (`buildFallbackOriginStory`, `buildFallbackRecap`, `buildFallbackNarration`, `null` blueprint).
  - Portraits: delegates to Gemini if configured, else deterministic SVG fallback (`buildFallbackPortraitSvg`).
  - TTS: calls `ResilientTtsProvider`.
  - STT: calls `sttProvider` (with optional Gemini fallback).
  - `getHealthInfo()`: returns `{ llm, llmFallback, tts, stt, aiNodeConfigured, aiNodeReachable? }` using a fast `1.5s` `GET <AI_NODE_URL>/healthz` (or `<LOCAL_LLM_URL>/api/tags` when direct URL is used) cached for `10s` so `/health` stays instantaneous and never leaks secrets.
- `server/src/app.ts` adds `ai` metadata to `GET /health` when `deps.ai.getHealthInfo` is present (keeping `{ status: 'ok', service: 'runemasters' }` unchanged).

### 7. Containerized AI Node Stack (`ai-node/`)
```
ai-node/
  docker-compose.yml       # Production GPU stack (NVIDIA runtime: ollama, kokoro-tts, whisper-stt, caddy)
  docker-compose.cpu.yml   # Local dev CPU override (no GPU required)
  Caddyfile                # Bearer-auth reverse proxy (:8090): /llm/*, /tts/*, /stt/*, /healthz
  .env.example             # AI_NODE_API_KEY, OLLAMA_MODEL=qwen3.5:9b, OLLAMA_NUM_PARALLEL=4, etc.
  README.md                # Local dev quickstart + GCP L4 GPU VM & Cloud Run Direct VPC Egress guide
```
- **Caddy route map (`:8090`)**:
  - `GET /healthz` → `200 ok` (no auth required for VPC health checks)
  - All other routes check `Authorization: Bearer {$AI_NODE_API_KEY}` when `AI_NODE_API_KEY` is non-empty (returns `401` otherwise).
  - `handle_path /llm/*` → `reverse_proxy ollama:11434`
  - `handle_path /tts/*` → `reverse_proxy kokoro-tts:8880`
  - `handle_path /stt/*` → `reverse_proxy whisper-stt:8000`
- Internal services (`ollama`, `kokoro-tts`, `whisper-stt`) publish **no host ports** by default in `docker-compose.yml`; only Caddy exposes `8090` (bound to internal VPC/localhost).

## Risks / Trade-offs

- **[Risk] Ollama VRAM exhaustion when `OLLAMA_NUM_PARALLEL=4` with Qwen3.5's 256K default context** → Mitigation: Explicitly send `options: { num_ctx: 2048 }` (interactive) and `4096` (blueprint) on every request, set `OLLAMA_MAX_LOADED_MODELS=1`, and document VRAM sizing (`4b`/`9b`/`27b`) in `ai-node/README.md`.
- **[Risk] First cold request on AI Node stalls if model isn't pulled or loaded yet** → Mitigation: Set `OLLAMA_KEEP_ALIVE=-1`, document initial model pull in `ai-node/README.md`, and enforce fast `5s` interactive timeout + `30s` circuit breaker with Gemini failover.
- **[Risk] Empty `AI_NODE_API_KEY` in production could leave Caddy unauthenticated** → Mitigation: Document generating a strong secret stored in GCP Secret Manager and keeping the VM firewall restricted to Cloud Run Direct VPC Egress subnet only (no external IP or public ingress on `8090`/`11434`).
- **[Risk] GCP TTS ADC token fetch failing on local dev machines without ADC** → Mitigation: Support `GCP_TTS_API_KEY` alongside Cloud Run ADC and gracefully fall back to browser `speechSynthesis` on any auth error.
- **[Risk] Node 22 `FormData` + `Blob` upload quirks with Faster-Whisper** → Mitigation: Strip `;codecs=...` from `mimeType` and attach a matching filename extension (`audio.webm`, `audio.wav`, `audio.mp4`); verify with mocked `fetch` unit test inspecting `FormData` entries.

## Migration Plan

1. Existing deployments with `AI_MODE=mock` or `AI_MODE=gemini` continue working with zero config changes.
2. **Local dev**: Start `ai-node/` with CPU (or GPU) override, set `AI_MODE=local` + `AI_NODE_URL=http://localhost:8090` in root `.env`, verify `GET /health`.
3. **GCP production**: Provision Compute Engine L4 VM with private VPC IP, run `docker compose up -d`, store `AI_NODE_API_KEY` in Secret Manager, configure Cloud Run Direct VPC Egress + `AI_MODE=local` + `AI_NODE_URL=http://<vm-private-ip>:8090` (+ optional `GEMINI_API_KEY` for failover).
4. **Rollback**: Set `AI_MODE=gemini` or `LLM_PROVIDER=gemini` / `TTS_PROVIDER=gemini` on Cloud Run to switch back immediately with zero code changes or redeploys.
