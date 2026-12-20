# Proposal

## Why

Tabletop RPG nights are often slowed down by setup friction, heavy rules bookkeeping, mandatory party roles (like dedicated healers), and clunky single-screen interfaces. This change establishes Milestone 1 (`core-dungeon-mvp`) of a Jackbox-style couch co-op D&D dungeon crawler that pairs a shared Smart TV 2D pixel dungeon view and right-hand combat/story log with personal phone controllers via QR pairing, combining fast deterministic phased grid combat with an AI-driven voice Dungeon Master.

## What Changes

- **Platform & GCP Foundation**: Introduce a TypeScript monorepo (`shared/`, `server/`, `web/`) targeting Google Cloud Platform: Cloud Run hosting Node + Fastify + Socket.IO for native real-time WebSockets, Firestore for persistence, Firebase Auth for user accounts, and the Google Gemini API for AI DM structured JSON output, speech-to-text (STT), and text-to-speech (TTS).
- **Auth & Zero-Typing Smart TV Pairing**: Add Firebase Auth supporting Google Sign-In, Email/Password, and Quick Guest Join (with optional later account upgrade). Opening `/tv` displays a QR code, 6-letter room code, and one-click audio unlock so the Host claims the TV from their phone and configures Difficulty (`Story`, `Normal`, `Hard`, `Nightmare`) and MVP session length (`30m` or `1h`) before friends join the lobby via QR code.
- **Characters & Tier 1 Progression (Lv 1–5 on a 20-Level Schema)**:
  - Add 7 classes (*Fighter, Berserker, Paladin, Rogue, Ranger, Wizard*, and *White Wizard*) with duplicates allowed. Include *Blood Tap* (Wizard HP-to-MP conversion) and *Twin Blessing* (White Wizard amplified party buffs, heals, and ranged revive) while keeping White Wizard strictly optional.
  - Add 5 races (*Human, Elf, Dwarf, Halfling, Half-Orc*) with positive-only stat leans and signature passives.
  - Unify Skills and Magic under a 4-button phone combat HUD (`Attack` | `Defend` | `Abilities` | `Item`), giving every character universal 1-MP `First Aid`.
  - Implement Tier 1 (Lv 1–5) progression on a forward-compatible 20-level data model: shared party XP, immediate post-fight level-up with a celebratory ~25% HP/MP recovery boost, Lv 4 Perk Choice #1, and Lv 5 Signature Upgrade I.
  - Add personal inventories, 3 gear slots (*Weapon*, *Armor* with Physical AC vs. Magic Defense tradeoff, *Trinket*), and class-matched personal loot drops.
- **Phased Simultaneous Grid Combat**:
  - Render a `10x8` to `14x10` 2D pixel dungeon grid with a right-hand combat & story log on `/tv` and a zoomed tappable mini-grid on `/play`.
  - Run enemy telegraphs (Phase 0), simultaneous player planning with live Shared Ghost Plans and teammate tile-claim lockout (Phase 1), and Option A phased resolution (Phase 2: `Defend (+AC, +small MP) & Buffs -> Player Move -> Player Actions -> Enemy Phase`).
  - Use deterministic `d20` roll-to-hit math (`Atk vs AC` for physical, `Mag vs Magic Defense` for offensive magic) incorporating armor, monster archetypes (*Armored, Skirmisher, Brute, Caster*), buffs/debuffs, Natural 20 crits, and Natural 1 fumbles.
  - Add a 5-second Overkill prompt (`Retarget` another foe in range or auto-`Defend` with unspent MP refunded), a `Downed` state at 0 HP revivable via `First Aid`, items, or White Wizard ranged revive (wipe fails the dungeon), and no auto-heal between fights.
- **Exploration, Voice Interrupts & AI DM**:
  - Start new parties with a short AI-narrated Origin Story spoken on `/tv` before entering the dungeon directly.
  - Move the party together room-to-room through a procedural dungeon graph paced to `30m` (3–4 rooms) or `1h` (5–6 rooms), steering toward the boss climax near ~80% of target session duration.
  - Add Push-to-Talk phone voice actions (with text and quick-chip fallback) transcribed via Gemini STT and governed by a unified **3-second `+1 React`** window (strictly 1 Lead + 1 Reactor, no chains) for both counter-actions and pausing door transitions to prep.
  - Run deterministic exploration and opposed skill checks rolled on `/tv`, seamless transition from exploration to combat on the same pixel room, Gemini structured JSON responses with TV TTS audio (plus mute/text fallback), and risky Dungeon Rest restoring 25% HP/MP with Difficulty-scaled ambush probability.

### Out of Scope (Deferred to Future Changes)

- **`campaigns-and-progression` (Change 2)**: Full Lv 6–20 abilities/perks/signature upgrades/ultimates, Town Hub (Inn 100% rest, simultaneous phone shop, Quest Board), multi-dungeon persistent party carry-over, `2h`/`4h`/`Multiday` pause/save with "Previously on..." recaps, and friend drop-in matched to party level. (Change 1 data schemas MUST accommodate these cleanly.)
- **`pixel-polish-and-deploy` (Change 3)**: Expanded pixel sprite animations, sound effects, and production Cloud Run hardening.

## Capabilities

### New Capabilities
- `auth-and-pairing`: Firebase Auth (Google, Email/Password, Quick Guest Join + account upgrade), zero-typing Smart TV QR/room-code pairing with audio unlock, host TV claim and session setup (`30m`/`1h`, Difficulty), and lobby join/ready synchronization.
- `characters-and-progression`: 7 classes (duplicates allowed), 5 races, universal 1-MP `First Aid`, 4-button action palette (`Attack`, `Defend`, `Abilities`, `Item`), Tier 1 (Lv 1–5) progression on a 20-level schema, shared party XP, post-fight celebratory level-ups, personal inventories, 3 gear slots, and class-matched personal loot drops.
- `grid-combat`: 2D pixel grid arena + combat log on TV and mini-grid on phone, enemy telegraphs, simultaneous planning with live Shared Ghost Plans and tile lockout, Option A phased resolution, deterministic `d20` vs. AC / Magic Defense combat math, 5-second Overkill prompt, `Downed` revival, party wipe, and no inter-room auto-heal.
- `exploration-and-ai-dm`: AI-narrated Origin Story, room-to-room party movement across a duration-paced dungeon graph, Push-to-Talk voice actions (with text/chip fallback) via Gemini STT, unified 3-second `+1 React` interrupt window (1 Lead + 1 Reactor), door-entry prep, deterministic skill checks, Gemini structured JSON DM with TV TTS narration, and risky 25% Dungeon Rest with Difficulty-scaled ambush chance.
- `realtime-architecture`: TypeScript monorepo (`shared/`, `server/`, `web/`), shared HTML5 2D `<canvas>` nearest-neighbor pixel renderer, Fastify + Socket.IO server on Cloud Run with WebSocket auto-reconnect hydration, forward-compatible Firestore schema, and Gemini API adapter for JSON, STT, and TTS.

### Modified Capabilities
<!-- None: greenfield project with no existing specs under openspec/specs/. -->

## Impact

- **New codebase structure**: `shared/` (types, combat/skill-check engine, class/race/Lv 1–20 schemas, dungeon generator), `server/` (Fastify, Socket.IO room/state machines, Firebase Admin, Firestore repositories, Gemini API adapter, Cloud Run `Dockerfile`), `web/` (React app with `/tv` and `/play` routes, HTML5 2D pixel Canvas renderer, `MediaRecorder` voice capture, TTS playback).
- **External services & dependencies**: Google Cloud Run, Cloud Firestore, Firebase Authentication, Google Gemini API (structured generation, STT, TTS), Socket.IO, Fastify, React, Vite, TypeScript.
- **No breaking changes**: Initial greenfield change; no existing code or specs are modified.
