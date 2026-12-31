# exploration-and-ai-dm Specification

## Purpose

Defines the AI-narrated party Origin Story, session-length dungeon pacing, room-to-room group movement, Push-to-Talk voice actions with the unified 3-second `+1 React` interrupt window, deterministic exploration skill checks, spoken TV TTS narration, and risky Dungeon Rests.

## Requirements

### Requirement: AI-narrated Origin Story straight into dungeon
The system SHALL generate and speak aloud on `/tv` a brief Origin Story introducing how a new party formed, then transition the party directly into the first dungeon room without visiting a Town Hub.

#### Scenario: New party begins session
- **WHEN** the Host starts a session for a newly formed party
- **THEN** `/tv` displays and reads aloud a concise AI-generated Origin Story referencing the party's heroes and immediately loads Room 1 on the pixel map

### Requirement: Duration-paced dungeon graph and group movement
The system SHALL generate a connected 2D branching maze graph sized to the selected session length—`30m` (5–6 rooms including boss), `1h` (8–10 rooms), `2h` (11–14 rooms), `4h` (15–18 rooms), or `Multiday` (12–16 rooms)—connect rooms via two-way `north`/`south`/`east`/`west` doors, move the entire party together room-to-room, and steer the AI Dungeon Master toward the boss encounter once ~80% of target session time has elapsed for timed sessions (with no forced cutoff for `Multiday`).

#### Scenario: Pacing director triggers boss climax
- **WHEN** elapsed session time reaches ~80% of the chosen duration (`30m` or `1h`)
- **THEN** the system flags the pacing directive so the AI DM guides the next doorway directly into the dungeon boss room

#### Scenario: Extended timed dungeon sizing
- **WHEN** the Host selects `2h` or `4h` for a dungeon run
- **THEN** the system generates 11–14 rooms (for `2h`) or 15–18 rooms (for `4h`) including a boss sanctum and applies the ~80% pacing director against the chosen duration

#### Scenario: Multiday session has no forced boss steering
- **WHEN** the Host selects `Multiday` for a campaign delve
- **THEN** the system never forces the 80% boss-cutoff steering directive regardless of elapsed time, letting the party explore at their own pace and pause/save between sessions

#### Scenario: Branching maze navigation with compass exits
- **WHEN** the party stands in a junction room with multiple unlocked exits
- **THEN** `/play` displays compass-labeled exit buttons (`North`, `South`, `East`, `West`) showing destination room names for visited rooms or `Unexplored` for unvisited rooms

### Requirement: Push-to-Talk voice actions with text and quick-chip fallback
The system SHALL let any player hold a Push-to-Talk button on `/play` during exploration to record a spoken action transcribed for the AI DM, and SHALL provide text input and quick action chips (`Inspect`, `Loot`, `Rest`, `Next Room`) as fallbacks.

#### Scenario: Spoken exploration action
- **WHEN** a player presses and releases the Push-to-Talk button while speaking an action
- **THEN** the system transcribes the audio, displays the transcript on `/tv` under that character's name, and opens the 3-second `+1 React` window

#### Scenario: Fallback text or chip action
- **WHEN** a player submits a typed action or taps a quick chip like `Inspect`
- **THEN** the system treats it identically to a transcribed spoken action and opens the 3-second `+1 React` window

### Requirement: Unified three-second `+1 React` interrupt window
The system SHALL allow at most one Reactor (1 Lead + 1 Reactor, no chains) to press `React` either within 3 seconds of the Lead pressing their button or during the 3-second countdown after the Lead's transcript appears, covering both counter-actions and pausing door transitions to prep.

#### Scenario: Teammate counters a Lead action
- **WHEN** Player A says "I attack the merchant!" and Player B taps `React` within 3 seconds and says "I grab his arm to stop him!"
- **THEN** the system locks out any additional reactors and submits both actions together to the AI DM (triggering an opposed deterministic check if warranted)

#### Scenario: Teammate pauses a door transition
- **WHEN** Player A initiates moving through a door to the next room and Player B taps `React` within 3 seconds
- **THEN** the system pauses the room transition so the party can prep (heal, use items, inspect); if nobody reacts before the 3-second timer expires, the entire party enters the next room

#### Scenario: Third player attempts to chain react
- **WHEN** a Lead and one Reactor are already claimed for the current action window and Player C taps `React`
- **THEN** the system rejects Player C's interrupt with feedback that only one reaction is permitted

### Requirement: Deterministic exploration skill checks and seamless combat trigger
The system SHALL execute exploration and opposed skill checks deterministically on the server (rolling d20 with class/race bonuses and displaying the roll on `/tv`), and SHALL flip the active pixel room directly into Phase 0 combat when the AI DM triggers an encounter.

#### Scenario: AI DM calls for a skill check
- **WHEN** the AI DM responds with a structured `skillCheck` request (such as Perception, Stealth, Arcana, Persuasion, or an opposed STR vs. DEX check)
- **THEN** the server rolls the d20 deterministically using the character's stats, displays the result on `/tv`, and feeds the pass/fail back to the AI DM for narration

#### Scenario: Exploration triggers combat
- **WHEN** an exploration action or trap springs an ambush or boss encounter
- **THEN** the system spawns the encounter's enemies onto the current pixel room grid and switches `/tv` and `/play` directly into Phase 0 combat telegraphs

### Requirement: Spoken TV TTS narration with mute fallback
The system SHALL synthesize and play AI DM narration aloud through the `/tv` browser speakers using the configured TTS provider (`local` Kokoro-82M, `elevenlabs`, `gcp`, `gemini`, or `browser`) without blocking room transitions, while logging the matching text in the right-hand story/combat log and falling back cleanly to browser speech synthesis or mute/text-only mode.

#### Scenario: AI DM delivers room narration
- **WHEN** the AI DM produces a narration payload
- **THEN** `/tv` appends the concise text (2–4 sentences) to the right-hand log and plays the synthesized audio unless TV narration is muted

#### Scenario: Non-blocking room transition narration
- **WHEN** the party enters a new dungeon room while TTS synthesis is slow or rate-limited
- **THEN** `/tv` and `/play` transition into the room immediately and play the synthesized audio (or browser speech fallback) asynchronously once available

#### Scenario: Browser speech fallback when configured TTS fails
- **WHEN** the configured TTS provider (`local`, `elevenlabs`, `gcp`, or `gemini`) fails, times out, or enters rate-limit cooldown
- **THEN** the server emits the narration text with empty audio data so `/tv` speaks the line via built-in browser `speechSynthesis` when unmuted

### Requirement: Risky Dungeon Rest with Difficulty-scaled ambush chance
The system SHALL allow the party to attempt a Dungeon Rest between fights to restore 25% of Max HP and Max MP while rolling for a random ambush scaled by Difficulty: Story (~15%), Normal (~30%), Hard (~45%), and Nightmare (~60%).

#### Scenario: Safe Dungeon Rest
- **WHEN** the party rests in the dungeon and the ambush roll does not trigger
- **THEN** every living hero restores 25% of Max HP and Max MP and the TV logs the rest outcome

#### Scenario: Ambushed during Dungeon Rest
- **WHEN** the party rests in the dungeon and the ambush roll triggers
- **THEN** the system interrupts the rest and immediately starts a combat encounter on the current pixel grid

### Requirement: Non-repeating room inspection and looting
The system SHALL track per-room `inspected` and `looted` state, gray out and disable the `Inspect` and `Loot` quick buttons once completed for a room, and pass those flags to the AI DM so completed actions are not repeated.

#### Scenario: Room already inspected or looted
- **WHEN** a player completes `Inspect` or `Loot` in the current dungeon room
- **THEN** the room marks that action complete, `/play` disables and grays out that button for the room, and the server rejects duplicate quick-chip attempts

### Requirement: Post-room recovery Rune channeling
The system SHALL allow players to channel unlocked healing Runes (such as `First Aid Rune`, `Grace Rune`, `Twin Blessing Rune`) and `Blood Tap Rune` during exploration after clearing a room or while preparing before a door.

#### Scenario: Player channels First Aid Rune between fights
- **WHEN** a hero with at least 1 MP selects `First Aid Rune` in the exploration Runes drawer targeting a wounded ally
- **THEN** the server spends 1 MP, restores HP to that ally, logs the heal on `/tv`, and syncs updated HP/MP across all clients

### Requirement: Pause, save snapshot, and AI-voiced resume recap
The system SHALL allow the Host to pause and save the full session snapshot (room graph, hero positions, combat state if any, town state, HP/MP, inventories, and campaign log) at any point during exploration, combat, or Town, and SHALL generate and narrate an AI-voiced "Previously on Rune Masters..." recap on `/tv` when resuming a paused session.

#### Scenario: Host pauses and saves mid-dungeon
- **WHEN** the Host taps Pause & Save during an active exploration, Town, or combat session
- **THEN** the server persists the full authoritative session snapshot with status `paused`, notifies all connected devices, and preserves exact state for later resumption

#### Scenario: Host resumes a paused session with AI recap
- **WHEN** the Host selects a paused session and taps Resume on `/play`
- **THEN** the server hydrates the saved snapshot, generates a concise recap summarizing the party's latest progress (with deterministic fallback on AI failure), displays and speaks it aloud on `/tv`, and lets players reconnect straight into the saved state
