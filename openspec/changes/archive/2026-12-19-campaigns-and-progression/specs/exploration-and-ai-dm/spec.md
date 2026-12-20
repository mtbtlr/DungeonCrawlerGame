# Spec Delta

## MODIFIED Requirements

### Requirement: Duration-paced dungeon graph and group movement
The system SHALL generate a room graph sized to the selected session length—`30m` (3–4 rooms including boss), `1h` (5–6 rooms), `2h` (8–10 rooms), `4h` (12–15 rooms), or `Multiday` (unbounded campaign delve)—move the entire party together room-to-room, and steer the AI Dungeon Master toward the boss encounter once ~80% of target session time has elapsed for timed sessions (with no forced cutoff for `Multiday`).

#### Scenario: Pacing director triggers boss climax
- **WHEN** elapsed session time reaches ~80% of the chosen duration (`30m` or `1h`)
- **THEN** the system flags the pacing directive so the AI DM guides the next doorway directly into the dungeon boss room

#### Scenario: Extended timed dungeon sizing
- **WHEN** the Host selects `2h` or `4h` for a dungeon run
- **THEN** the system generates 8–10 rooms (for `2h`) or 12–15 rooms (for `4h`) including a boss sanctum and applies the ~80% pacing director against the chosen duration

#### Scenario: Multiday session has no forced boss steering
- **WHEN** the Host selects `Multiday` for a campaign delve
- **THEN** the system never forces the 80% boss-cutoff steering directive regardless of elapsed time, letting the party explore at their own pace and pause/save between sessions

## ADDED Requirements

### Requirement: Pause, save snapshot, and AI-voiced resume recap
The system SHALL allow the Host to pause and save the full session snapshot (room graph, hero positions, combat state if any, town state, HP/MP, inventories, and campaign log) at any point during exploration, combat, or Town, and SHALL generate and narrate an AI-voiced "Previously on Rune Masters..." recap on `/tv` when resuming a paused session.

#### Scenario: Host pauses and saves mid-dungeon
- **WHEN** the Host taps Pause & Save during an active exploration, Town, or combat session
- **THEN** the server persists the full authoritative session snapshot with status `paused`, notifies all connected devices, and preserves exact state for later resumption

#### Scenario: Host resumes a paused session with AI recap
- **WHEN** the Host selects a paused session and taps Resume on `/play`
- **THEN** the server hydrates the saved snapshot, generates a concise recap summarizing the party's latest progress (with deterministic fallback on AI failure), displays and speaks it aloud on `/tv`, and lets players reconnect straight into the saved state
