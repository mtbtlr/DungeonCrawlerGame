# Design

## Context

See `proposal.md` for motivation and scope. Currently `shared/src/engine/dungeon.ts` constructs a linear array of rooms (`room_1 -> room_2 -> ... -> room_N`) with one East door per room, `explorationController.ts` spawns heroes at the same default tile on every transition, `aiDmProvider.ts` only receives a flat list of rooms, and `TvView.tsx` devotes the entire right-hand sidebar to the scrollable Combat & Story Log.

## Goals / Non-Goals

**Goals:**
- Guarantee every generated dungeon is a connected 2D grid with side branches, dead ends, reciprocal cardinal doors, and clear perimeter wall openings.
- Enforce server-authoritative monster gatekeeping (no sneaking past living enemies to unvisited rooms) while preserving backtracking to visited rooms and keeping cleared/looted/disarmed/discovered state strictly persistent.
- Give Treasure, Trap, and Story rooms meaningful one-time gameplay hooks enriched by Hybrid AI storytelling (with deterministic fallback).
- Pin a crisp fog-of-war minimap at the top of the `/tv` right-hand sidebar directly above the Combat & Story Log.

**Non-Goals:**
- Multi-step puzzle mechanics (pressure plates, rune sequences, lever chasms).
- Respawning wandering monsters inside cleared rooms.
- Free-form AI grid topology generation (Hybrid AI themes a server-validated grid so maps can never become disconnected or unplayable).

## Decisions

### 1. Validated 2D Branching Maze Generator (`shared/src/engine/dungeon.ts`)
- Add `DoorDirection = 'north' | 'south' | 'east' | 'west'`, `RoomTrap`, expanded `DungeonRoom['roomType']` (`'entry' | 'combat' | 'puzzle' | 'treasure' | 'trap' | 'story' | 'boss'`), `gridX`/`gridY` on `DungeonRoom`, `direction?: DoorDirection` on `DungeonDoor`, and `storyBeat?` / `storyDiscovered?` on `DungeonRoom`.
- Randomized growing-tree generator places `room_1` at `(0, 0)` and expands into unoccupied cardinal neighbors until hitting the duration target (`30m`: 5–6, `1h`: 8–10, `2h`: 11–14, `4h`: 15–18, `Multiday`: 12–16), occasionally connecting a loop edge (`~15%`) and ensuring at least one dead end or branch.
- BFS from `startRoomId` picks the farthest room as `bossRoomId`. Non-entry, non-boss dead-end leaves prioritize `treasure` and `story` rooms; remaining interior nodes mix `combat` and `trap` rooms (with at least 1 `treasure`, 1 `trap`, and 1 `story` room on every dungeon >= 5 rooms).
- Each edge creates reciprocal doors with exact wall tile coordinates (`north`: `(midX, 0)`, `south`: `(midX, height-1)`, `east`: `(width-1, midY)`, `west`: `(0, midY)`), clearing interior obstacles directly adjacent to doorway tiles so heroes never spawn trapped.
- Export `findShortestRoomPath(graph, fromRoomId, toRoomId): string[]` (BFS) for Boss Steering minimap highlights.
- *Alternative considered*: Asking Gemini to output raw `(x, y)` coordinates and doors — rejected because malformed coordinates or disconnected subgraphs could soft-lock a session.

### 2. Monster Gatekeeping & Persistent Backtracking (`server/src/game/explorationController.ts`)
- In `initiateEnterDoor`, check: if `!currentRoom.cleared && currentRoom.monsterIds.length > 0` AND `!targetRoom.visited`, reject with `'Defeat the monsters before advancing into unexplored rooms!'`. Retreating to an already-visited room is allowed.
- Track `enteredFromDirection` (the opposite of the door traversed) when calling `initRoomHeroPositions(room, fromDir)` so heroes spawn cleanly beside the matching doorway wall.
- On room transition, trigger an armed trap once if a player exits forward through an armed Trap room (leaving living heroes at `>= 1 HP`).
- If `targetRoom.visited` was already `true`, skip first-visit narration/TTS and do not mutate `cleared`, `looted`, `inspected`, `props`, `trap`, or `storyDiscovered`; append a brief system log (`"The party returns to <Room Name>."`).

### 3. Trap, Story, and Treasure Room Hooks
- **Treasure (`treasure`)**: Pre-marked `cleared: true`, no monsters, spawns a high-value `Vault Chest` prop granting boosted personal loot (extra gold + guaranteed class-matched gear or upgraded consumable per hero) once opened.
- **Trap (`trap`)**: Pre-marked `cleared: true`, carries `trap: RoomTrap` (`perception | dexterity | arcana`, DC scaled by tier, `damageDice`, `disarmed`, `triggered`). Expose `explore:disarm_trap` (and wire `Inspect` quick chip to attempt disarm when appropriate) rolling deterministic d20 + skill bonus: success disarms for bonus XP (`+20 * tier`); failure springs the trap once for non-lethal chip damage (`>= 1 HP` floor).
- **Story (`story`)**: Pre-marked `cleared: true`, carries `storyBeat` and an interactive `Lore Monument` prop. Expose `explore:examine_lore` (and allow prop interaction) to log + speak the AI-authored lore clue via TTS, mark `storyDiscovered = true`, and restore `~15%` HP/MP once per party.

### 4. Hybrid AI Topology Blueprint (`server/src/ai/`)
- Extend `DungeonBlueprintInput.rooms` with `gridX`, `gridY`, `neighbors`, and optional `trapName`.
- Extend `DungeonBlueprintResult.rooms` with optional `storyBeat` and `trapDescription`.
- Update Gemini prompt & JSON schema (and `MockAiDmProvider`) so interconnected rooms receive evocative names, Boss-foreshadowing clues inside Story rooms, trap flavor, and hallway transitions, with deterministic fallbacks if Gemini fails or times out.

### 5. Pinned Upper-Right Fog-of-War Minimap (`web/src/components/DungeonMinimap.tsx`)
- Render `<DungeonMinimap />` pinned at the top of `.tv-log` directly above the scrollable Combat & Story Log (compact ~175px height so log readability stays high on 1080p and 720p TVs).
- Uses crisp SVG pixel-grid rectangles and lines auto-scaled to visited + frontier `(gridX, gridY)` bounds:
  - Visited rooms: color-coded by archetype with simple crisp glyphs (`E`, `⚔`, `◆`, `!`, `✦`, `♛`) and subtle checkmark when cleared/looted/disarmed/discovered.
  - Current room: glowing gold border.
  - Adjacent unvisited rooms connected to a visited room: dashed `?` silhouette.
  - All other rooms: hidden under fog-of-war.
  - When `bossSteeringActive` is true, highlight the shortest corridor path edges from `findShortestRoomPath` in pulsing crimson.
- `ExplorationController.tsx` renders compass-labeled exit buttons (`North`, `South`, `East`, `West`) showing the room name for visited targets, `Unexplored` for unvisited targets, and disabled/locked state with a clear label when monsters block an unvisited exit.

## Risks / Trade-offs

- **[Risk] Existing unit/E2E tests assume `30m` = 3–4 rooms or `2h` = 8–10 rooms or single-direction doors** → Mitigation: Update `dungeon.test.ts` and `campaign-flow.test.ts` to match the new branching maze sizing and assert connectivity, backtracking persistence, and monster gatekeeping.
- **[Risk] Doorway tiles blocked by room cover obstacles** → Mitigation: Explicitly clear obstacles inside a 2-tile clearance zone around every cardinal door tile when generating room geometry.
- **[Risk] TV sidebar vertical space on smaller screens** → Mitigation: Cap minimap container height at `180px` with `flex-shrink: 0` while keeping `.tv-log-entries` `flex: 1; overflow-y: auto`.
