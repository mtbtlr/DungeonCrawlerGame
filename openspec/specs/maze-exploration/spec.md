# maze-exploration Specification

## Purpose

Replaces linear single-door room chains with connected 2D branching maze dungeons featuring Monster, Treasure, Trap, Story, and Boss rooms, strict monster gatekeeping with persistent backtracking, Hybrid AI storytelling, and a fog-of-war minimap pinned above the TV story log.

## Requirements

### Requirement: Connected 2D branching maze layout with cardinal doors
The system SHALL generate each dungeon as a guaranteed-connected 2D grid (`gridX`, `gridY`) containing side branches and dead-end alcoves connected by two-way `north`, `south`, `east`, and `west` doors placed on matching room walls, placing the Boss Sanctum at maximum distance from the Entry Hall and spawning heroes beside the opposite wall they entered through.

#### Scenario: Branching maze connectivity and wall-matched spawning
- **WHEN** a new dungeon graph is generated for a session
- **THEN** every room is reachable from the Entry Hall via reciprocal cardinal doors aligned on the room perimeter walls, at least one branch or dead end exists, and stepping north through a door spawns the party along the south wall of the destination room

### Requirement: Monster gatekeeping and persistent room state on backtracking
The system SHALL bar forward doors leading to unvisited rooms while living monsters occupy the current room (no sneaking past monsters), while permitting retreat to already-visited rooms. Returning to a previously visited or cleared room SHALL never respawn monsters, refill opened chests, re-arm traps, or re-grant story blessings.

#### Scenario: Forward door barred while monsters live
- **WHEN** living enemies remain in the current room and a player attempts to enter a door leading to an unvisited room
- **THEN** the server rejects the move and prompts the party to defeat the monsters first, while still allowing retreat through doors to previously visited rooms

#### Scenario: Backtracking through a cleared room
- **WHEN** the party returns from a dead end to a previously cleared, looted, or visited room
- **THEN** monsters remain defeated, chests stay open, traps stay disarmed or triggered, story boons do not re-trigger, and the log records a brief return message instead of replaying first-entry narration

### Requirement: Treasure, Trap, and Story room archetypes with Hybrid AI theming
The system SHALL populate branching mazes with `combat` (Monster), `treasure` (rich side-branch chests), `trap` (one-time hazard disarmable via deterministic skill check for bonus XP or triggered once on failure/rushing), `story` (AI-voiced lore discovery tied to the dungeon mystery granting a one-time party boon), and `boss` rooms. Gemini AI SHALL theme rooms from the validated branching topology with deterministic fallback.

#### Scenario: Disarming versus springing a Trap room
- **WHEN** a player attempts to disarm an armed trap in a Trap room
- **THEN** a successful deterministic skill check disarms it safely for bonus XP, whereas failing or exiting forward through an armed trap springs it once for party chip damage (never dropping living heroes below 1 HP)

#### Scenario: Discovering a Story room lore beat
- **WHEN** a player examines the lore monument in a Story room for the first time
- **THEN** `/tv` logs and speaks aloud the AI-authored story clue tied to the dungeon mystery, marks the story discovered, and grants a one-time ~15% HP/MP recovery boon

#### Scenario: Looting a side-branch Treasure room
- **WHEN** the party enters and opens the vault chest in a Treasure room
- **THEN** each hero receives boosted personal treasure drops (gold, class gear, or consumables) and the chest remains permanently opened on future visits

### Requirement: Upper-right fog-of-war minimap pinned above TV story log
The system SHALL render a compact fog-of-war dungeon minimap pinned at the top of the `/tv` right-hand sidebar directly above the Combat & Story Log, showing visited rooms with type/cleared icons, corridors, a glowing gold current-room marker, dashed `?` silhouettes for adjacent unvisited doors, fog-of-war over unseen rooms, and a boss-path highlight when Boss Steering activates.

#### Scenario: Fog-of-war updates as party explores
- **WHEN** the party moves into a new room in the maze
- **THEN** the pinned upper-right minimap marks that room visited with its archetype icon, reveals dashed `?` silhouettes for its unexplored cardinal neighbors, and updates the glowing current-room indicator

#### Scenario: Boss Steering highlights shortest path on minimap
- **WHEN** elapsed session time reaches ~80% of a timed session duration and Boss Steering activates
- **THEN** the minimap highlights the shortest corridor path from the current room toward the Boss Sanctum
