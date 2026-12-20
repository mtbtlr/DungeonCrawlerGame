# Tasks

## 1. Shared Maze Schema, Branching Generator & Pathfinding (`shared/`)

- [x] 1.1 Add `DoorDirection`, `RoomTrap`, expanded `DungeonRoomType` (`treasure`, `trap`, `story`), optional `gridX`/`gridY`/`trap`/`storyBeat`/`storyDiscovered` on `DungeonRoom`, and `direction?: DoorDirection` on `DungeonDoor` in `shared/src/types/schema.ts`, plus `'explore:disarm_trap'` and `'explore:examine_lore'` in `shared/src/types/events.ts`. Verify `npm run build -w @dungeon/shared` succeeds.
- [x] 1.2 Replace linear chain generation in `shared/src/engine/dungeon.ts` with the guaranteed-connected 2D branching maze generator (`30m`: 5–6, `1h`: 8–10, `2h`: 11–14, `4h`: 15–18, `Multiday`: 12–16 rooms), reciprocal N/S/E/W perimeter doors with doorway obstacle clearance, farthest-branch Boss Sanctum, `treasure`/`trap`/`story` room placement, and exported `findShortestRoomPath(graph, fromId, toId)`. Update `shared/src/__tests__/dungeon.test.ts` to verify branching connectivity, reciprocal doors, doorway clearance, room archetypes, and shortest-path lookup.

## 2. Server Hybrid AI Blueprint, Gatekeeping & Room Archetypes (`server/`)

- [x] 2.1 Extend `DungeonBlueprintInput` / `DungeonBlueprintResult` in `server/src/ai/aiDmProvider.ts`, `server/src/ai/mockAiProvider.ts`, and `server/src/ai/geminiProvider.ts` to pass branching topology (`gridX`, `gridY`, `neighbors`, `roomType`, `trapName`) and populate `storyBeat` / `trapDescription` with deterministic fallback. Update `geminiProvider.test.ts` to verify fallback and blueprint fields.
- [x] 2.2 Update `server/src/game/explorationController.ts` and `server/src/game/roomManager.ts` to: enforce monster gatekeeping (bar unvisited forward doors while monsters live, allow retreat to visited rooms), spawn heroes at the opposite wall of the door traversed, preserve all room state on backtracking without replaying first-entry narration, award boosted Treasure Room vault loot, implement `disarmTrap` (and one-time non-lethal trap spring on failure/rushing forward), and implement `examineLore` (AI-voiced story beat + one-time ~15% HP/MP recovery boon).
- [x] 2.3 Add/update unit and integration tests in `server/src/game/__tests__/explorationController.test.ts`, `server/src/__tests__/e2e-flow.test.ts`, and `server/src/__tests__/campaign-flow.test.ts` covering branching maze sizing, barred forward doors with living monsters, clean backtracking with zero respawns/refills, Trap disarm/spring, Story lore boon, and Treasure vault drops. Verify `npm test -- server` passes.

## 3. Pinned Upper-Right TV Minimap & Cardinal Navigation UI (`web/`)

- [x] 3.1 Create `web/src/components/DungeonMinimap.tsx` rendering the crisp fog-of-war dungeon minimap (visited rooms with archetype/cleared icons, corridors, glowing gold current room, dashed `?` unvisited frontier nodes, and pulsing crimson shortest path when `bossSteeringActive` is true). Add unit tests in `web/src/components/__tests__/minimap.test.ts` (or helper tests) verifying visibility/frontier/boss-path computation.
- [x] 3.2 Pin `<DungeonMinimap />` at the top of the right-hand sidebar directly above `Combat & Story Log` in `web/src/routes/TvView.tsx` with clean layout styling in `web/src/styles.css`, and ensure `pixelSprites.ts` renders cardinal doors cleanly along N/S/E/W perimeter walls plus subtle visual styling for Vault Chests and Lore Monuments.
- [x] 3.3 Update `web/src/components/ExplorationController.tsx` and `web/src/routes/PlayView.tsx` with compass-labeled exit buttons (`North`, `South`, `East`, `West` showing visited room names or `Unexplored`, barred indicator when monsters remain), a `Disarm Trap` button for armed Trap rooms, and an `Examine Lore` button for undiscovered Story rooms. Verify `npm run typecheck -w @dungeon/web` and `npm run build -w @dungeon/web` succeed.

## 4. Full Verification

- [x] 4.1 Run `npm run build`, `npm run typecheck`, `npm run lint`, and `npm test` across all workspaces and confirm exit code `0`.
- [x] 4.2 Run `openspec validate "maze-dungeons" --strict` and confirm all specs, design, and tasks validate cleanly with zero errors or warnings.

## Workflow follow-up

- After implementation and playtesting, archive the change with `/openspec-archive-change` (syncing `maze-exploration` and `exploration-and-ai-dm` into `openspec/specs/`).
