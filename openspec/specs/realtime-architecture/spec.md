# realtime-architecture Specification

## Purpose

Defines the system-level architecture contracts for the TypeScript monorepo, shared nearest-neighbor 2D pixel renderer, persistent WebSocket sync with Cloud Run reconnect hydration, forward-compatible Firestore data model, and Gemini AI adapter.

## Requirements

### Requirement: Shared TypeScript monorepo contract
The system SHALL organize code into `shared/`, `server/`, and `web/` workspaces so combat formulas, class/race/level data tables, event payloads, and dungeon types share a single source of truth across server and clients.

#### Scenario: Shared rules imported by client and server
- **WHEN** the phone UI previews valid targets or movement range for a character
- **THEN** it computes those previews using the same shared rules definitions enforced authoritatively by the server

### Requirement: Shared nearest-neighbor 2D pixel renderer
The system SHALL render the dungeon map, obstacles, sprites, ghost plans, and enemy telegraphs on an HTML5 2D canvas using nearest-neighbor scaling (`imageSmoothingEnabled = false`) shared between the `/tv` arena and the `/play` mini-grid.

#### Scenario: Crisp pixel scaling on Smart TV and phone
- **WHEN** the dungeon grid renders on a high-resolution TV browser or a mobile viewport
- **THEN** pixel tiles and sprites scale cleanly without bilinear blurring while displaying matching tile coordinates on both screens

### Requirement: Real-time WebSocket sync with reconnect hydration
The system SHALL synchronize room state, ghost plans, combat resolution, voice transcripts, and timers over persistent WebSockets with automatic reconnect and full state hydration so disconnects (including Cloud Run's 60-minute connection limit) do not drop active sessions.

#### Scenario: Client reconnects mid-session
- **WHEN** a `/tv` or `/play` client disconnects unexpectedly and reconnects to the server
- **THEN** the client authenticates back into its room and receives the authoritative current room snapshot (phase, grid, HP/MP, active timers, and log) without losing progress

### Requirement: Forward-compatible Firestore persistence schema
The system SHALL persist `users`, `characters`, `parties`, and `gameSessions` documents in Firestore using schemas capable of representing Levels 1–20, perk choices, Town Hub state, campaign memory, and paused multiday session snapshots without breaking migrations in future milestones.

#### Scenario: MVP character saved with 20-level structure
- **WHEN** a player creates a Level 1 character during `core-dungeon-mvp`
- **THEN** Firestore stores structured fields for `level`, `xp`, `perks`, `signatureRank`, `equipment` (Weapon/Armor/Trinket), `inventory`, and `partyId` compatible with Levels 1–20 and future Town Hub progression

### Requirement: Validated Gemini AI adapter with deterministic fallback
The system SHALL route all AI DM narrative generation, speech-to-text transcription, and text-to-speech synthesis through a single server-side provider adapter that strictly validates structured JSON responses and falls back cleanly on malformed output or API timeouts.

#### Scenario: AI DM returns malformed JSON or times out
- **WHEN** the Gemini API fails validation or exceeds the response timeout during an exploration turn
- **THEN** the server retries once or returns a safe deterministic fallback narration without crashing the room or corrupting game state
