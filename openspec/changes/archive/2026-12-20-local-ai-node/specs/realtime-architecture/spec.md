# Spec Delta

## MODIFIED Requirements

### Requirement: Validated Gemini AI adapter with deterministic fallback
The system SHALL route all AI DM narrative generation, speech-to-text transcription, and text-to-speech synthesis through a single server-side provider adapter that shares validated structured JSON prompts and schemas across cloud Gemini and local AI Node backends, falling back cleanly on malformed output or API timeouts.

#### Scenario: AI DM returns malformed JSON or times out
- **WHEN** the active AI DM provider (cloud Gemini or local AI Node) fails validation or exceeds the response timeout during an exploration turn
- **THEN** the server retries once or falls back to the configured secondary LLM provider or a safe deterministic fallback narration without crashing the room or corrupting game state

## ADDED Requirements

### Requirement: Decoupled server-side AI provider routing
The system SHALL allow independent server-side configuration of LLM text, LLM fallback, TTS output, and STT input providers via environment variables while preserving backward compatibility with `AI_MODE=mock | gemini` and never exposing AI Node URLs or credentials to clients.

#### Scenario: Backward-compatible existing AI_MODE configuration
- **WHEN** an operator sets only `AI_MODE=mock` or `AI_MODE=gemini` without per-modality overrides
- **THEN** the server routes all AI modalities to mock or Gemini respectively, matching previous behavior

#### Scenario: AI Node mode defaults to local Kokoro TTS and Whisper STT with Gemini fallback
- **WHEN** an operator sets `AI_MODE=local` alongside `AI_NODE_URL` and a `GEMINI_API_KEY`
- **THEN** the server configures local Qwen3.5 LLM (with Gemini fallback), local Kokoro-82M TTS, and local Faster-Whisper STT without exposing internal URLs or tokens to `/tv` or `/play`

### Requirement: Dedicated AI Node local LLM adapter
The system SHALL support calling a dedicated AI Node over either Ollama native `/api/chat` (`qwen3.5:9b`, thinking tokens disabled, JSON schema `format`, bounded `num_ctx`, `keep_alive: -1`) or an OpenAI-compatible `/v1/chat/completions` protocol with optional Bearer token authentication, strict timeouts, an unreachable circuit breaker, and seamless failover to Gemini when configured.

#### Scenario: Ollama native structured JSON request disables thinking tokens
- **WHEN** `LOCAL_LLM_PROTOCOL` is `ollama` (default) and the server requests exploration narration or a dungeon blueprint
- **THEN** the adapter sends `think: false`, `stream: false`, `keep_alive: -1`, bounded `num_ctx` (`2048` interactive / `4096` blueprint), and the shared JSON schema in `format`, with `Authorization: Bearer <token>` when `AI_NODE_API_KEY` is configured

#### Scenario: AI Node unreachable triggers circuit breaker and Gemini failover
- **WHEN** the local AI Node fails with a network error, 5xx status, or timeout and `LLM_FALLBACK=gemini` is active
- **THEN** the adapter trips its unreachable cooldown so subsequent calls fail over immediately to Gemini (and deterministic narration if Gemini fails) without stalling gameplay

#### Scenario: OpenAI-compatible protocol swap for vLLM or llama-server
- **WHEN** `LOCAL_LLM_PROTOCOL` is set to `openai`
- **THEN** the adapter sends requests to `/v1/chat/completions` with structured JSON schema options and thinking disabled using the same validated response parser

### Requirement: Pluggable voice synthesis and transcription providers
The system SHALL support pluggable TTS providers (`local` Kokoro-82M, `elevenlabs`, `gcp`, `gemini`, and `browser`) wrapped in a shared resilience layer (bounded LRU cache, `5s` timeout, rate-limit/offline breaker, browser fallback) and pluggable STT providers (`local` Faster-Whisper, `gemini`, and `mock`) with optional Gemini STT fallback.

#### Scenario: Local Kokoro TTS synthesizes speech with caching
- **WHEN** `TTS_PROVIDER=local` synthesizes a narration line via `/v1/audio/speech` and the same line is requested again
- **THEN** the first call returns synthesized audio from Kokoro and the second call returns the cached audio clip with zero extra network calls

#### Scenario: ElevenLabs or GCP TTS selected by configuration
- **WHEN** an operator sets `TTS_PROVIDER=elevenlabs` (with API key and voice ID) or `TTS_PROVIDER=gcp` (with API key or Cloud Run ADC)
- **THEN** the server synthesizes DM narration through the selected provider and falls back to empty audio (triggering TV browser speech) if that provider fails or rate-limits

#### Scenario: Local Whisper STT falls back to Gemini on failure
- **WHEN** `STT_PROVIDER=local` encounters an unreachable AI Node or error while `STT_FALLBACK=gemini` is configured
- **THEN** the server transcribes the player's Push-to-Talk audio via Gemini without dropping the exploration turn

### Requirement: Containerized AI Node stack and health diagnostics
The repository SHALL include a ready-to-use `ai-node/` Docker Compose stack (Ollama, Kokoro-82M TTS, Faster-Whisper STT, and a Bearer-authenticated Caddy reverse proxy) with a CPU local-dev override and GCP VPC setup documentation, and SHALL report active AI provider modes and node reachability on `GET /health` without leaking secrets.

#### Scenario: Health endpoint reports AI matrix safely
- **WHEN** a client or orchestrator calls `GET /health`
- **THEN** the response includes the active `llm`, `llmFallback`, `tts`, `stt` provider identifiers and optional AI Node reachability status without returning any API keys, bearer tokens, or private credentials
