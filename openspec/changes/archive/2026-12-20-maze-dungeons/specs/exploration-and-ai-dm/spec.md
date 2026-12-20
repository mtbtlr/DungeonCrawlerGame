# Spec Delta

## MODIFIED Requirements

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
