# Proposal

## Why

Relying solely on Gemini's free tier for Dungeon Master narration, dungeon blueprints, STT, and TTS exposes Rune Masters to rate limits (`429`), multi-second voice delays, and external API unavailability during game nights. Adding a decoupled, self-hosted **AI Node** running Apache 2.0 **Qwen3.5** (Ollama), **Kokoro-82M** TTS, and **Faster-Whisper** STT—with configurable **ElevenLabs**, **GCP TTS**, and **Gemini** options plus automatic failover—eliminates rate limits, cuts voice latency, and supports both local development and GCP Cloud Run production.

## What Changes

- **Decoupled server-side AI provider routing**: Keep backward compatibility with `AI_MODE=mock | gemini | local | hybrid` while introducing independent `LLM_PROVIDER` (`local | gemini | mock`), `LLM_FALLBACK` (`gemini | none`), `TTS_PROVIDER` (`local | elevenlabs | gcp | gemini | browser`), `STT_PROVIDER` (`local | gemini | mock`), and `STT_FALLBACK` (`gemini | none`) configuration routed exclusively through the game server.
- **Shared DM prompt and JSON schema contract**: Extract structured DM JSON schemas, system instructions, prompt builders, and JSON sanitizers out of `geminiProvider.ts` into a shared `dmPrompts.ts` module so local Qwen3.5 and cloud Gemini enforce the exact same response contract.
- **Dedicated AI Node local LLM adapter**: Add `localLlmProvider.ts` supporting Ollama native `/api/chat` (`qwen3.5:9b`, `think: false`, grammar-constrained `format` JSON schema, bounded `num_ctx: 2048`/`4096`, `keep_alive: -1`) and an optional `LOCAL_LLM_PROTOCOL=openai` toggle for future `vLLM`/`llama-server` migration, optional Bearer auth for private VPC access, strict timeouts (`5s` interactive / `20s` blueprint), unreachable circuit breaker (`30s`), and seamless failover to Gemini then deterministic narration.
- **Pluggable TTS and STT providers with shared resilience**: Default AI Node mode to local **Kokoro-82M** TTS (`/v1/audio/speech`) and local **Faster-Whisper** STT (`/v1/audio/transcriptions`), while also supporting **ElevenLabs** (`eleven_flash_v2_5`), **GCP Cloud TTS** (`Chirp 3 HD` / `Neural2`), **Gemini**, and zero-wait **browser** `speechSynthesis`. Wrap TTS in a single `ResilientTtsProvider` (40-clip bounded LRU cache, `5s` timeout, `60s` rate-limit/offline breaker, automatic browser fallback).
- **Ready-to-use AI Node Docker stack (`ai-node/`)**: Provide a production GPU `docker-compose.yml` (`ollama`, `kokoro-tts`, `whisper-stt`, and Bearer-authenticated `caddy` proxy), a `docker-compose.cpu.yml` override for local CPU development, `Caddyfile`, `.env.example`, and a setup guide covering local dev and GCP Compute Engine L4 VM + Cloud Run Direct VPC Egress (never exposing port `11434` publicly).
- **Health and startup diagnostics**: Extend `GET /health` and server startup logs to report active providers (`llm`, `llmFallback`, `tts`, `stt`) and AI Node reachability without exposing keys or bearer tokens.

## Capabilities

### New Capabilities
<!-- None; this extends the existing server AI adapter and spoken narration contracts. -->

### Modified Capabilities
- `realtime-architecture`: Extend the single server-side AI adapter requirement to share validated prompts/schemas across cloud Gemini and local AI Node providers; add decoupled provider routing, local LLM adapter behavior, pluggable TTS/STT providers, and containerized AI Node health diagnostics.
- `exploration-and-ai-dm`: Update spoken TV TTS narration to reflect non-blocking room-transition narration and pluggable TTS providers with instant browser speech fallback.

## Impact

- **Server (`@dungeon/server`)**:
  - `server/src/ai/dmPrompts.ts` (new — extracted shared prompts, schemas, sanitizer)
  - `server/src/ai/geminiProvider.ts` (reuse `dmPrompts.ts`, expose voice methods cleanly)
  - `server/src/ai/localLlmProvider.ts` (new — Ollama native + OpenAI-compat adapter)
  - `server/src/ai/ttsProviders.ts` (new — `ResilientTtsProvider`, Kokoro, ElevenLabs, GCP TTS, Gemini, browser)
  - `server/src/ai/sttProviders.ts` (new — Faster-Whisper local, Gemini, mock, fallback)
  - `server/src/ai/compositeProvider.ts` (new — combines LLM + fallback + TTS + STT behind `AiDmProvider`)
  - `server/src/ai/providerFactory.ts` (new — builds provider matrix from env vars)
  - `server/src/ai/aiDmProvider.ts` (add optional `getHealthInfo?()` type)
  - `server/src/app.ts` & `server/src/index.ts` (wire factory and `/health` diagnostics)
- **Infrastructure & Docs**:
  - `ai-node/docker-compose.yml`, `ai-node/docker-compose.cpu.yml`, `ai-node/Caddyfile`, `ai-node/.env.example`, `ai-node/README.md`
  - `.env.example` (document decoupled AI Node, ElevenLabs, and GCP TTS variables)
- **Dependencies**: Zero new npm packages required (uses Node 22 built-in `fetch`, `FormData`, `Blob`, and existing `firebase-admin` ADC for GCP TTS).
- **Tests**: Unit tests for `localLlmProvider`, `ttsProviders`, `sttProviders`, `compositeProvider` + `providerFactory`, and `/health` diagnostics.
