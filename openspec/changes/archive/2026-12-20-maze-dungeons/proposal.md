# Proposal

## Why

Dungeons are currently a linear 1D room chain with only a single East door, no backtracking, and every chamber acting like a standard combat hall. Turning dungeons into AI-themed 2D branching mazes with distinct room archetypes (Monster, Treasure, Trap, Story, and Boss) and a pinned upper-right fog-of-war minimap makes exploration genuinely tactical, mysterious, and rewarding.

## What Changes

- **2D Branching Maze Generator & Cardinal Doors**: Replace linear room chains with a guaranteed-connected 2D branching grid (`gridX`, `gridY`) sized by session duration (`30m`: 5–6 rooms, `1h`: 8–10 rooms, `2h`: 11–14 rooms, `4h`: 15–18 rooms, `Multiday`: 12–16 rooms) with two-way `north`, `south`, `east`, and `west` doors, side branches, dead-end treasure/story alcoves, and opposite-wall hero entry spawns.
- **Monster Gatekeeping & Persistent Backtracking**: Prevent sneaking past living monsters by barring forward doors to unvisited rooms until the current room is cleared (retreating to an already-visited room remains allowed). Returning to a visited or cleared room never respawns monsters, refills chests/treasure, re-arms traps, or re-grants story blessings, and logs a brief return line instead of replaying first-entry narration.
- **Varied Room Archetypes & Hybrid AI Storytelling**: Add `treasure` (rich side-branch chests), `trap` (deterministic `Inspect / Disarm` skill check or one-time trap trigger), and `story` (AI-voiced lore discovery tied to the dungeon's mystery plus a one-time party boon) alongside `entry`, `combat`, and `boss` rooms. Feed the validated branching topology and room archetypes to Gemini AI (with deterministic fallback) to author interconnected room names, lore clues, trap descriptions, and transitions.
- **Pinned Upper-Right Fog-of-War Minimap on `/tv`**: Pin a compact pixel dungeon minimap at the top of the right-hand sidebar directly above the Combat & Story Log showing visited rooms with archetype/cleared icons, connecting corridors, a glowing gold current-room marker, dashed `?` silhouettes for adjacent unvisited rooms, fog-of-war over unseen rooms, and a pulsing shortest-path highlight toward the Boss Sanctum when ~80% Boss Steering activates.
- **Out of Scope**: Puzzle-room mini-games (pressure plates, rune-sequence doors, lever-bridged chasms), Rune crafting/slotting, class rebalancing, and Cloud Run deployment.

## Capabilities

### New Capabilities
- `maze-exploration`: Connected 2D branching maze layout with cardinal doors, monster gatekeeping and persistent backtracking state, Treasure/Trap/Story room archetypes with Hybrid AI theming, and the pinned upper-right fog-of-war TV minimap.

### Modified Capabilities
- `exploration-and-ai-dm`: Update `Duration-paced dungeon graph and group movement` to reflect branching 2D maze sizing and two-way cardinal navigation.

## Impact

- **`shared/`**: `DoorDirection`, expanded `DungeonRoomType` (`entry | combat | puzzle | treasure | trap | story | boss`), `RoomTrap`, `gridX`/`gridY` on `DungeonRoom`, `direction` on `DungeonDoor`, `storyBeat`/`storyDiscovered`, branching `generateDungeonGraph`, and `findShortestRoomPath`.
- **`server/`**: `aiDmProvider`, `geminiProvider`, and `mockAiProvider` (topology-aware Hybrid AI blueprint), `explorationController` (monster gatekeeping, opposite-wall spawning, backtracking persistence, `disarmTrap`, story lore boon), and `roomManager` (`explore:disarm_trap` / `explore:examine_lore` wiring).
- **`web/`**: New `web/src/components/DungeonMinimap.tsx`; updates to `TvView.tsx` (pinned upper-right minimap above the log), `ExplorationController.tsx` (compass exit buttons, Disarm Trap / Examine Lore controls), `DungeonCanvas.tsx` / `pixelSprites.ts` (cardinal wall doors and trap/lore visual cues), and `styles.css`.
