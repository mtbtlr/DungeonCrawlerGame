# Tasks

## 1. Shared Schemas, Biome Types & Reaction Events (`shared/`)

- [x] 1.1 Add `BiomeId`, `BiomeIdSchema`, optional `biome?: BiomeId` on `DungeonGraph`, and `biomeId: BiomeId` on `QuestOffer` in `shared/src/types/schema.ts`, and default `generateDungeonGraph` in `shared/src/engine/dungeon.ts` to accept/store `biome` (defaulting to `'sunken_crypt'`). Verify `npm run build -w @dungeon/shared` and `dungeon.test.ts` pass.
- [x] 1.2 Extend `CombatActionEvent` in `shared/src/types/combat.ts` with optional `vfxKind`, `aoeTiles`, and `targetDefeated` fields, and add `CouchReactionId`, `COUCH_REACTIONS`, `CouchReactionEvent`, `'player:react'`, and `'tv:reaction'` to `shared/src/types/events.ts`. Add/update unit tests in `shared/src/__tests__/` confirming schema validation and `COUCH_REACTIONS` entries; verify `npm test` passes for `@dungeon/shared`.

## 2. Server Biome Wiring, VFX Metadata & Reaction Cooldown (`server/`)

- [x] 2.1 Update `server/src/game/townController.ts` so quest templates map cleanly across all 5 `BiomeId` values (`sunken_crypt`, `lava_vault`, `frozen_sanctum`, `mossy_ruins`, `astral_spire`) and pass `quest.biomeId` through `embark` into `roomManager.launchDungeon` (updating `server/src/game/__tests__/townController.test.ts` to verify biome forwarding).
- [x] 2.2 Update `server/src/game/combatController.ts` to populate `vfxKind`, `aoeTiles` (for AoE Runes), and `targetDefeated` (when enemy HP reaches `<= 0`) on emitted `combat:action_event` payloads. Update `combatController.test.ts` to assert VFX metadata and `targetDefeated`.
- [x] 2.3 Track `lastReactionMs: Map<string, number>` on `ActiveRoom` in `server/src/game/types.ts` and implement `'player:react'` in `server/src/game/roomManager.ts` (joined players only, `1500ms` cooldown, broadcasts `'tv:reaction'`). Update `ActiveRoom` test fixtures and add integration assertions in `server/src/__tests__/campaign-flow.test.ts` (or a new test) covering valid reactions, cooldown rejection, and quest biome propagation. Verify `npm test` passes for `@dungeon/server`.

## 3. Multi-Biome Tilesets, Ambient Particles & Animated Town Square (`web/src/canvas/`)

- [x] 3.1 Create `web/src/canvas/biomes.ts` defining `BIOME_PALETTES` for all 5 biomes (`sunken_crypt`, `lava_vault`, `frozen_sanctum`, `mossy_ruins`, `astral_spire`) with floor, wall, door, prop, and ambient particle configs, plus `getBiomePalette(biomeId?)` defaulting safely to `'sunken_crypt'`. Add unit tests in `web/src/canvas/__tests__/biomes.test.ts`.
- [x] 3.2 Update `web/src/canvas/pixelSprites.ts` to accept biome palettes for floors/walls/doors, add idle breathing bob and walk-cycle leg swing for hero/monster sprites, and add VFX drawing helpers (arrow projectile, fire/ice/arcane bolts, melee cleave arc, AoE burst ring, healing light beam, and pixel death dissolve burst).
- [x] 3.3 Update `web/src/canvas/DungeonCanvas.tsx` to read `biome` from `dungeonGraph` (passed as prop), render pooled ambient particles (`<= 40`), trigger new combat VFX & death dissolve from `activeAction.event`, and apply subtle damped screen shake on crits and boss hits. Verify `npm run typecheck -w @dungeon/web` passes.
- [x] 3.4 Create `web/src/canvas/TownCanvas.tsx` rendering the animated pixel Town Square (cobblestone plaza, Crimson Hearth Inn with flickering lantern and chimney smoke, Market stall, Quest Board, breathing hero sprites, and live `READY` / `IN TOWN` / `OFFLINE` badges) and integrate it at the top of `TvView.tsx`'s Town Hub above compact quest cards. Verify `npm run build -w @dungeon/web` succeeds.

## 4. Expanded Web Audio SFX & Auto-Ducking Ambient Loops (`web/src/audio/`)

- [x] 4.1 Extend `web/src/audio/sfx.ts` with `playUiSfx` supporting `level_up`, `dice_roll`, `coin`, `chest`, `door`, `boss_intro`, and `reaction`, plus an explicit `sfxMuted` guard. Verify `npm run typecheck -w @dungeon/web` passes.
- [x] 4.2 Create `web/src/audio/bgm.ts` implementing `BgmController` with Web Audio step-sequenced loops for `town`, `explore`, and `boss`, smooth gain ducking during DM TTS playback, clean oscillator/timer teardown on unmount or mute, and `musicMuted` support. Add unit tests for track/ducking state guards in `web/src/audio/__tests__/audio.test.ts` (mocking `AudioContext` gracefully).
- [x] 4.3 Wire independent `TTS`, `SFX`, and `Music` toggle buttons on `/tv` in `web/src/routes/TvView.tsx`, connect `BgmController` to game status/boss state and TTS playback ducking, and trigger `playUiSfx` on skill checks, level-ups, market purchases/sales, chest/door events, boss combat start, and couch reactions.

## 5. Couch Reaction Bar & Big-Screen Callout Banners (`web/`)

- [x] 5.1 Add a compact quick-reaction tray (`COUCH_REACTIONS`) in `web/src/routes/PlayView.tsx` for joined players during `origin`, `town`, `exploring`, and `combat`, emitting `'player:react'` with a local ~1.5s button cooldown indicator and toast fallback on rate limit.
- [x] 5.2 Render floating animated reaction bubbles (capped at 8 active, showing emoji + hero name) and dramatic `CRITICAL HIT!` / `NATURAL 1!` callout banners in `web/src/routes/TvView.tsx` with crisp pixel-styled animations in `web/src/styles.css`.

## 6. Full Verification

- [x] 6.1 Run `npm run build`, `npm run typecheck`, `npm run lint`, and `npm test` across all workspaces and confirm exit code `0`.
- [x] 6.2 Run `openspec validate "pixel-polish" --strict` and confirm all specs, design, and tasks validate cleanly with zero errors or warnings.

## Workflow follow-up

- After implementation and playtesting, archive the change with `/openspec-archive-change` (syncing `pixel-presentation`, `grid-combat`, and `town-hub` into `openspec/specs/`).
- Start the separate `deploy` change for Cloud Run production hardening when ready.
