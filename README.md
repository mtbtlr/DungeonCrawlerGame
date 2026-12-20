# Rune Masters — AI Dungeon Crawler

A Jackbox-style couch co-op D&D dungeon crawler pairing a shared Smart TV (`/tv`) 2D pixel dungeon arena and combat/story log with personal phone controllers (`/play`) via QR code pairing.

## Workspace Layout

- `shared/` (`@dungeon/shared`): Types, Socket.IO event contracts, 7 classes & 5 races, Level 1–20 data model, gear/item/monster/difficulty tables, deterministic `d20` combat & skill-check engine, and dungeon graph generator.
- `server/` (`@dungeon/server`): Node + Fastify + Socket.IO server hosting static `web/dist`, WebSocket room/state sync, 3s `+1 React` exploration voice machine, 5s Overkill combat prompt, Firestore/Firebase Admin integration, and Google Gemini API adapter.
- `web/` (`@dungeon/web`): React + Vite SPA serving `/tv` (Smart TV arena, log, QR pairing, TTS narration) and `/play` (auth, character creation, mini-grid combat HUD, Push-to-Talk voice controls).

## Local Development (No External Credentials Needed)

Prerequisites: Node.js 22+ and npm.

1. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build shared types and packages:
   ```bash
   npm run build
   ```
4. Start the backend server (uses `STORE_MODE=memory`, `AUTH_MODE=dev`, and `AI_MODE=mock` by default):
   ```bash
   npm run dev:server
   ```
5. In a second terminal, start the Vite frontend dev server:
   ```bash
   npm run dev:web
   ```
6. Open `http://localhost:5173/tv` on a TV or desktop browser, click **Unlock Audio**, and scan the QR code (or open the `/play?room=<code>` link) on phone viewports to join.

## Scripts

- `npm run build` — Build `shared`, `web`, and `server`
- `npm run typecheck` — Run strict TypeScript checking across all workspaces
- `npm run lint` — Run ESLint across the repository
- `npm test` — Run all Vitest unit and integration tests
- `npm run dev:server` — Start the backend in watch mode (`http://localhost:8080`)
- `npm run dev:web` — Start the frontend Vite dev server (`http://localhost:5173`)

## Enabling Real Gemini AI & Voice

Set `AI_MODE=gemini` and provide `GEMINI_API_KEY=<your-key>` in `.env`.

Current models used by `GeminiAiDmProvider` via `@google/genai` Interactions API:
- Narrative DM (structured JSON): `gemini-4-hydrogen`
- Speech-to-Text (Push-to-Talk): `gemini-transcribe-1` (`v1beta`)
- Text-to-Speech (TV narrator): `gemini-3.8-flash-lite-tts`

## Enabling Firebase Auth & Firestore Emulators

Requires Java (JDK 17+) and `firebase-tools`:

```bash
npx firebase-tools@latest emulators:start --only auth,firestore
```

Set these environment variables:

```env
STORE_MODE=firestore
AUTH_MODE=firebase
GOOGLE_CLOUD_PROJECT=demo-dungeon-crawler
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
VITE_AUTH_MODE=firebase
```

Note: change `PORT` (for example `PORT=8081`) if Firestore Emulator uses `8080`.

## Deploying to Google Cloud Run

```bash
gcloud run deploy dungeon-crawler \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --timeout=3600 \
  --session-affinity \
  --max-instances=1 \
  --set-env-vars="STORE_MODE=firestore,AUTH_MODE=firebase,AI_MODE=gemini,GOOGLE_CLOUD_PROJECT=<PROJECT_ID>" \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

- `--timeout=3600` extends WebSocket lifetimes to Cloud Run's 60-minute max; clients auto-reconnect and hydrate full room state via `room:hydrate`.
- `--session-affinity` and `--max-instances=1` ensure all TV and phone clients share the same in-memory room state for MVP.
