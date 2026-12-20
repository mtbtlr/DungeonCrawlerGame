# Design

## Context

This is a greenfield project (see `proposal.md` for motivation and scope). We are building a couch co-op dungeon crawler where a Smart TV or desktop browser (`/tv`) hosts the shared 2D pixel dungeon map, combat/story log, and spoken AI Dungeon Master audio, while players connect via phones (`/play`) after scanning a QR code.

Key constraints shaping the architecture:
- Hosting on **Google Cloud Platform (Cloud Run)** with **Firestore**, **Firebase Auth**, and the **Google Gemini API**.
- Smart TV browsers have modest GPUs, painful text-entry UX, and strict autoplay audio rules.
- Sessions require real-time synchronization for live ghost plans, a **3-second `+1 React`** voice interrupt window, and a **5-second Overkill** combat prompt.
- Combat must feel snappy with **zero AI latency** per action, while exploration leans on AI narration, STT, and TTS.

## Goals / Non-Goals

**Goals:**
- Single containerized Node/TypeScript backend on Cloud Run running Fastify + Socket.IO for native WebSocket rooms and server-authoritative timers.
- Shared TypeScript rules (`shared/`) guaranteeing client previews and server resolution never diverge.
- Strict separation between deterministic game state (dice, HP/MP, grid movement, timers) and AI narration (structured JSON validated at runtime).
- Forward-compatible Firestore schemas covering Levels 1–20, perk selections, Town Hub state, and paused multiday saves so Change 2 (`campaigns-and-progression`) requires no breaking migration.
- Clean reconnect hydration across Cloud Run's 60-minute WebSocket timeout limit.

**Non-Goals:**
- Multi-region horizontal scaling or Redis Socket.IO adapter in MVP (single-instance Cloud Run with session affinity handles couch groups cleanly for v1).
- Executing gameplay math, HP/MP changes, or turn order inside LLM prompts.
- Implementing Town Hub, Levels 6–20 ability kits, `2h`/`4h`/`Multiday` save UI, or friend drop-in level matching (deferred to Change 2).

## System Architecture

```text
+--------------------+     +--------------------+     +--------------------+
|   SMART TV / PC    |     |   PHONE 1 (HOST)   |     |   PHONE 2..N       |
|   Browser (/tv)    |     |   Browser (/play)  |     |   Browser (/play)  |
| - HTML5 2D Canvas  |     | - Firebase Auth    |     | - QR Join / Guest  |
| - Right-Side Log   |     | - Claim TV / Setup |     | - Mini-Grid + HUD  |
| - TTS Audio Player |     | - Mini-Grid + HUD  |     | - Push-to-Talk Mic |
| - QR Join Code     |     | - Push-to-Talk Mic |     | - Personal Bag     |
+---------+----------+     +---------+----------+     +---------+----------+
          |                          |                          |
          +------------+-------------+-------------+------------+
                       |  HTTPS (REST / Health / Static SPA)
                       |  WSS (Socket.IO Rooms + Reconnect Hydration)
                       v
+--------------------------------------------------------------------------+
|                  CLOUD RUN SERVICE (Node + Fastify + Socket.IO)          |
|                                                                          |
|  +----------------------+  +----------------------+  +----------------+  |
|  |  ROOM & SYNC LAYER   |  | DETERMINISTIC ENGINE |  |  AI DM ENGINE  |  |
|  | - TV pairing & QR    |  | - Phased grid combat |  | - Origin story |  |
|  | - Ghost plan sync    |  | - d20 vs AC / MagDef |  | - Room stories |  |
|  | - 3s +1 React timer  |  | - Lv 1-5 (20 schema) |  | - Pacing clock |  |
|  | - 5s Overkill timer  |  | - Dungeon graph gen  |  | - STT & TTS    |  |
|  +----------+-----------+  +----------+-----------+  +-------+--------+  |
+-------------|-------------------------|----------------------|-----------+
              |                         |                      |
              v                         v                      v
     +------------------+     +-------------------+    +------------------+
     |    FIRESTORE     |     |   FIREBASE AUTH   |    |    GEMINI API    |
     | users, parties,  |     | Google, Email/Pw, |    | Structured JSON, |
     | characters,      |     | Anonymous Guest   |    | Audio STT, TTS   |
     | gameSessions     |     | (linkWithPopup)   |    |                  |
     +------------------+     +-------------------+    +------------------+
```

## Decisions

### 1. TypeScript Monorepo (`shared/`, `server/`, `web/`)
- **Choice**: Use npm workspaces with `shared/` (types, Socket.IO event contracts, class/race/Lv 1–20 definitions, deterministic d20 combat & skill-check engine, dungeon generator), `server/` (Fastify + Socket.IO + Firebase Admin + Gemini adapter), and `web/` (React + Vite SPA serving both `/tv` and `/play`, bundled/served cleanly).
- **Rationale**: Eliminates drift between phone range/target previews and authoritative server resolution, and keeps a single Docker image deployable to Cloud Run.
- **Alternative Considered**: Separate frontend (Vercel) + backend (Render/Cloud Run). Rejected because Cloud Run can serve both static assets and WebSockets under one origin with zero CORS complexity.

### 2. GCP Cloud Run + Firestore + Firebase Auth (over Render / Cloud SQL)
- **Choice**: Deploy on Cloud Run with Firestore (Native mode) and Firebase Auth (Google, Email/Password, and Anonymous Guest upgraded via account linking).
- **Rationale**: Consolidates hosting, auth, database, and Gemini API under one GCP project; scales to near-$0 between game nights; Firestore matches nested JSON documents (`Character`, `GameSession`, `DungeonGraph`) cleanly without Cloud SQL's always-on cost floor.
- **Alternative Considered**: Render + Managed Postgres (simpler always-on WS, but splits billing from GCP/Gemini and adds ~$14/mo floor). Cloud SQL (rejected due to ~$10–15/mo minimum idle cost and VPC setup).

### 3. Deterministic Server Authority vs. AI DM Structured JSON Contract
- **Choice**: Combat uses zero AI calls per action. Exploration calls Gemini via a single `AiDmProvider` adapter expecting strict Zod-validated JSON:
  ```ts
  interface AiDmResponse {
    narration: string; // 2-4 crisp sentences for TV TTS + log
    skillCheck?: {
      actorCharacterId: string;
      checkType: 'perception' | 'stealth' | 'arcana' | 'persuasion' | 'strength' | 'dexterity';
      dc: number;
      opposedCharacterId?: string;
      onPassSummary: string;
      onFailSummary: string;
    };
    effects: Array<
      | { type: 'grantGold'; amount: number }
      | { type: 'grantItem'; characterId: string; rarity: 'common' | 'uncommon' }
      | { type: 'doorReady'; targetRoomId: string }
      | { type: 'revealProp'; propId: string; description: string }
      | { type: 'applyTrapDamage'; characterId: string; amount: number }
    >;
    triggerCombat?: {
      reason: string;
      encounterTier: 'standard' | 'ambush' | 'boss';
    };
  }
  ```
- **Rationale**: Prevents LLM hallucinations from corrupting HP, MP, turn order, or loot, while keeping AI narration brisk and expressive. On malformed JSON or timeout, retry once then emit a safe deterministic fallback narration.
- **Alternative Considered**: Freeform LLM acting as combat referee. Rejected due to latency (seconds per swing) and inconsistent math.

### 4. Exploration Voice & Unified 3-Second `+1 React` State Machine
To handle both *simultaneous button presses* and *post-transcript reactions* cleanly with no race conditions, the server owns a single monotonic room lock:

```text
[IDLE]
  | Player A presses PTT (or submits text/chip / door move)
  v
[LEAD_CAPTURING]  <-- Starts 3s simultaneous-press window; Player A is Lead
  |                   If Player B presses React now, B is reserved as Reactor
  | Transcript ready (or text/chip submitted)
  v
[REACT_WINDOW]    <-- TV flashes Lead action + starts 3s countdown bar
  |                   (skipped to [REACT_CAPTURING] if B already reserved!)
  +-- Timer expires (no Reactor) --> [RESOLVING_AI_DM] (Lead only)
  +-- Player B taps React (locks out C..N) --> [REACT_CAPTURING]
                                                     | B transcript ready
                                                     v
                                               [RESOLVING_AI_DM] (Lead + Reactor)
                                                     |
                                                     v
                                               [TTS_PLAYBACK] --> [IDLE] (or [COMBAT_TELEGRAPH])
```

- **Door transitions** reuse the exact same state machine: Lead initiates `enterDoor(targetRoomId)`, opening `[REACT_WINDOW]`; if unclaimed after 3s, the server immediately moves the whole party into `targetRoomId`. If Reactor claims it, the transition cancels back to `[IDLE]` so the party can prep (heal, items, inspect).
- **Strict 1 Lead + 1 Reactor**: Server rejects any third player attempting to claim `Reactor` with a non-blocking toast.

### 5. Phased Simultaneous Combat & 5-Second Overkill State Machine

```text
[PHASE_0_TELEGRAPH]
  Server computes enemy AI intents (move arrow, target tile/AoE) & broadcasts
  v
[PHASE_1_PLANNING]
  Players pick Move tile + 1 Action (Attack | Defend | Abilities | Item).
  Server enforces tile-claim map (Set<tileKey>) -> live ghost broadcast to /tv
  & locked-tile sync to /play.
  All living heroes locked in (or round timer expires)
  v
[PHASE_2A_DEFEND_AND_BUFFS]
  Apply Defend (+AC, damage reduction, +MP regen) & party buffs/Blood Tap
  v
[PHASE_2B_PLAYER_MOVE]
  Move heroes simultaneously to claimed destination tiles
  v
[PHASE_2C_PLAYER_ACTIONS]  (sequential cursor over locked player actions)
  For each action:
    If target enemy is already dead:
      If other valid enemies exist in range:
        Emit [OVERKILL_PROMPT] to that player (5s server timer)
        - Player picks new target -> resolve against new target
        - Player picks Defend OR 5s expires -> refund unspent MP, run Defend
      Else:
        Refund unspent MP, run Defend
    Else:
      Roll d20 (+ Halfling Lucky reroll on first Nat 1) vs AC or Magic Defense
      Apply damage/heals/revive -> broadcast combat log event
  v
[PHASE_2D_ENEMY_ACTIONS]
  Surviving enemies execute telegraphed intents (check Half-Orc Relentless / Downed)
  v
  All enemies dead? --> [VICTORY: XP, Personal Drops, Immediate Lv-Up Boost] --> [EXPLORATION]
  All heroes Downed? --> [PARTY_WIPE]
  Otherwise --> next round [PHASE_0_TELEGRAPH]
```

### 6. Forward-Compatible Firestore Data Model
Four top-level collections designed to support Levels 1–20, Town Hub, and Multiday pause/save without migrations:
- `users/{uid}`: `{ displayName, email, isGuest, authProvider, createdAt }`
- `characters/{charId}`: `{ ownerUid, name, raceId, classId, level (1..20), xp, maxHp, maxMp, currentHp, currentMp, perks: string[], signatureRank (0..4), equipment: { weapon, armor, trinket }, inventory: ItemStack[], gold, partyId, createdAt }`
- `parties/{partyId}`: `{ name, originStory, memberIds: string[], difficulty, campaignLog: string[], townState: { unlocked: boolean, shopSeed?: string }, updatedAt }`
- `gameSessions/{sessionId}`: `{ roomCode, partyId, hostUid, tvConnected, status ('pairing'|'lobby'|'origin'|'exploring'|'combat'|'paused'|'victory'|'wipe'), difficulty, targetDurationMinutes (30|60|120|240|0), elapsedSeconds, dungeonGraph, currentRoomId, activeCombatState, logEntries, updatedAt }`

Active high-frequency transient state (ghost paths, 3s/5s timers) lives in server memory during play; durable milestones (lobby ready, room transitions, combat round completion, loot, level-ups, pause) persist to Firestore.

### 7. HTML5 2D `<canvas>` Nearest-Neighbor Pixel Renderer
- **Choice**: Shared pure-TypeScript canvas renderer in `web/src/canvas/` using procedural/atlas pixel sprites drawn with `ctx.imageSmoothingEnabled = false`.
- **Rationale**: Lightweight for Smart TV browsers, crisp at 4K without bilinear blur, and directly reusable in both `/tv` (full `10x8`–`14x10` room view) and `/play` (zoomed interactive mini-grid centered on the hero with touch hit-testing).
- **Alternative Considered**: Phaser/PixiJS. Rejected for MVP because bundle size and WebGL quirks on low-end Smart TV browsers add unnecessary risk when 2D canvas handles a `14x10` grid effortlessly.

### 8. Cloud Run WebSocket Configuration & Reconnect Hydration
- Configure Cloud Run with `--max-instances=1` (MVP) and session affinity enabled, timeout set to `3600s` (60 min max).
- Socket.IO client enables automatic reconnection with exponential backoff and sends `{ roomCode, role ('tv' | 'player'), idToken }`. On reconnect, the server replies with a full authoritative `room:hydrate` snapshot (including remaining milliseconds on any active timer) so the 60-minute limit causes at most a brief seamless reconnect.
- On `/tv`, require a single remote OK/click to unlock the Web Audio / HTMLAudioElement playback context before TTS audio begins.

## Risks / Trade-offs

- **[Risk] Smart TV browser blocks autoplay TTS audio** → Mitigation: `/tv` pairing screen surfaces a prominent one-click `Unlock Audio` button before gameplay; fall back cleanly to visible text log if audio remains locked/muted.
- **[Risk] Cloud Run 60-minute WebSocket timeout disconnects `1h`+ sessions** → Mitigation: Client Socket.IO auto-reconnect + `room:hydrate` snapshot restores exact UI/timer state seamlessly; active room state persists on round/room boundaries in Firestore.
- **[Risk] Gemini STT/TTS or DM JSON latency slows exploration** → Mitigation: Keep prompts compact and cap DM narration at 2–4 sentences; run combat 100% deterministically with zero AI calls; fall back to deterministic narration on timeout or malformed JSON; always offer text/quick-chip exploration input.
- **[Risk] Simultaneous Voice press race conditions** → Mitigation: Single server-authoritative monotonic state machine (`IDLE -> LEAD_CAPTURING -> REACT_WINDOW -> REACT_CAPTURING -> RESOLVING_AI_DM`) keyed per room, with exact server timestamps.
- **[Risk] Single Cloud Run instance restarts lose transient mid-round ghosts** → Mitigation: Checkpoint `gameSessions` to Firestore on every room entry, combat round completion, loot drop, and level-up.
- **[Risk] Phone mini-grid tap inaccuracy on small screens** → Mitigation: Render zoomed viewport centered around the hero with generous tile touch targets, clear highlight borders for valid move/attack tiles, and subtle haptic/visual confirmation before locking in.

## Migration Plan

Greenfield deployment:
1. Provision GCP project services (Cloud Run, Firestore Native, Firebase Auth providers: Google, Email/Password, Anonymous, and Gemini API key in Secret Manager).
2. Run local dev with Firebase Emulator Suite + mockable `AiDmProvider` option for fast deterministic testing.
3. Containerize `server/` + built `web/` into a single Cloud Run image and deploy with `--timeout=3600`, `--session-affinity`, and `--max-instances=1` for MVP.
4. Rollback strategy: Cloud Run instant revision rollback; Firestore documents are additive and forward-compatible.
