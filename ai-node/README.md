# Rune Masters — Dedicated AI Node

Self-hosted Docker stack providing:
- **Ollama** (`qwen3.5:9b`, Apache 2.0) — DM narration, dungeon blueprints, origin stories, recaps
- **Kokoro-82M** (`kokoro-fastapi`) — fast neural TTS (`/v1/audio/speech`, default voice `bm_george`)
- **Faster-Whisper** (`faster-whisper-server`) — Push-to-Talk STT (`/v1/audio/transcriptions`)
- **Caddy** (`:8090`) — single Bearer-authenticated reverse proxy (`/llm/*`, `/tts/*`, `/stt/*`, `/healthz`)

Backend ports (`11434`, `8880`, `8000`) are **never** published to the host network.

---

## Model Sizing Guide (Qwen3.5, Apache 2.0)

| Model | Disk / VRAM | Best For |
| --- | --- | --- |
| `qwen3.5:4b` | ~3.3–4.0 GB | Local CPU/tight 8–12 GB GPUs, snappy short lines |
| `qwen3.5:9b` | ~6.6–7.6 GB | **Default sweet spot** for 12–24 GB GPUs (L4 / RTX 4070+) |
| `qwen3.5:27b` | ~17–20 GB | 24+ GB GPUs when prioritizing rich multi-turn storytelling |

Note: The game server explicitly sends `think: false` and bounded `options.num_ctx` (`2048` interactive / `4096` blueprint) on every request so `OLLAMA_NUM_PARALLEL=4` does not exhaust VRAM.

---

## 1. Local Development Setup

### Option A — CPU Override (No NVIDIA GPU)
```bash
cd ai-node
cp .env.example .env
# Edit AI_NODE_API_KEY in .env (or leave blank on localhost only)
docker compose -f docker-compose.yml -f docker-compose.cpu.yml up -d
```

### Option B — Local NVIDIA GPU
```bash
cd ai-node
cp .env.example .env
docker compose up -d
```

### Pull Qwen3.5 into Ollama
```bash
docker exec -it runemasters-ollama ollama pull qwen3.5:9b
# Or for lighter local laptops:
# docker exec -it runemasters-ollama ollama pull qwen3.5:4b
```

### Verify AI Node Health
```bash
curl http://127.0.0.1:8090/healthz
curl -H "Authorization: Bearer change-me-to-a-long-random-token" http://127.0.0.1:8090/llm/api/tags
```

### Configure Rune Masters Root `.env`
```env
AI_MODE=local
AI_NODE_URL=http://127.0.0.1:8090
AI_NODE_API_KEY=change-me-to-a-long-random-token
LOCAL_LLM_MODEL=qwen3.5:9b
# Optional overrides:
# TTS_PROVIDER=elevenlabs
# ELEVENLABS_API_KEY=...
# GEMINI_API_KEY=...   # Enables automatic failover if AI Node is offline
```

---

## 2. GCP Production Deployment (L4 GPU VM + Cloud Run Direct VPC Egress)

1. **Create a private Compute Engine GPU VM** (e.g., `g2-standard-4` with 1× NVIDIA L4, Ubuntu + NVIDIA Container Toolkit) inside the same VPC as your Cloud Run service.
   - Assign **no external IP** (or block all public ingress to `8090` / `11434`).
   - Add a VPC firewall rule allowing TCP `8090` **only** from your Cloud Run Direct VPC Egress subnet.
2. **Generate and store `AI_NODE_API_KEY`** in **GCP Secret Manager**:
   ```bash
   openssl rand -hex 32 | gcloud secrets create AI_NODE_API_KEY --data-file=-
   ```
3. **Start the AI Node on the VM** with `AI_NODE_BIND_HOST=<vm-private-ip>` (e.g. `10.128.0.5`) in `ai-node/.env`:
   ```bash
   cd ai-node
   docker compose up -d
   docker exec -it runemasters-ollama ollama pull qwen3.5:9b
   ```
4. **Configure Cloud Run**:
   - Enable **Direct VPC Egress** on the same VPC/subnet.
   - Set environment variables:
     - `AI_MODE=local`
     - `AI_NODE_URL=http://<vm-private-ip>:8090`
     - `LLM_FALLBACK=gemini` (optional safety net if VM is stopped/restarting)
     - `TTS_PROVIDER=local` (or `elevenlabs` / `gcp` / `gemini` / `browser`)
   - Mount `AI_NODE_API_KEY` (and optional `GEMINI_API_KEY` / `ELEVENLABS_API_KEY`) from Secret Manager.
5. **Check live status**:
   `GET https://<cloud-run-url>/health` returns the active provider matrix and `ai.aiNodeReachable` with zero secrets exposed.
