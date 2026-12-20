# Proposal

## Why

Every dungeon currently renders with a single hardcoded dark-purple stone palette, the `/tv` Town Hub consists of plain HTML cards, combat projectiles are single colored dots over static idle sprites, audio covers only basic combat SFX with a single TTS mute toggle, and players have no couch reaction channel during dramatic moments. Adding cohesive visual, animation, audio, and couch-reaction polish makes Rune Masters feel alive on a living-room Smart TV while keeping Cloud Run deployment isolated in a separate change.

## What Changes

- **Multi-Biome Tilesets & Animated Town Square**: Add structured `BiomeId` (`sunken_crypt`, `lava_vault`, `frozen_sanctum`, `mossy_ruins`, `astral_spire`) on `QuestOffer` and `DungeonGraph` with distinct pixel floor/wall/door palettes, themed props, and drifting ambient canvas particles (embers, snow, spores, dust, starlight). Add an animated 2D pixel Town Square canvas at the top of `/tv` showing the Crimson Hearth Inn (flickering lantern & chimney smoke), Market stall, Quest Board, cobblestone plaza, breathing party hero sprites, and live `READY` / `IN TOWN` / `OFFLINE` badges above compact quest cards.
- **Expanded Sprite Animations & Combat VFX**: Add multi-frame idle breathing and walk cycles for heroes and monsters, distinct weapon/Rune visual effects (arrows, fire/ice/arcane bolts, melee cleave arcs, AoE burst rings, healing light beams), enemy death dissolve particles, and subtle screen shake on critical hits and boss hits.
- **Expanded Web Audio SFX & Auto-Ducking Ambient Loops**: Add level-up fanfare, exploration skill-check dice-roll clatter, Market coin jingle, chest/door SFX, boss entrance sting, and lightweight Web Audio retro synth loops (`town`, `explore`, `boss`) that automatically duck while AI DM TTS plays, with independent `TTS`, `SFX`, and `Music` toggles on `/tv`.
- **Couch Reactions & Big-Screen Callouts**: Add a compact quick-reaction tray on `/play` for joined players (`⚔️`, `🔥`, `🎉`, `😱`, `💀`, `🛡️` with a ~1.5s server-enforced cooldown) that floats animated reaction bubbles with hero names onto `/tv`, plus dramatic animated `CRITICAL HIT!` and `NATURAL 1!` callout banners on `/tv`.
- **Out of Scope**: Production Cloud Run deployment/hardening (deferred to a separate `deploy` change) and spectator-only joins (reactions are restricted to joined players).

## Capabilities

### New Capabilities
- `pixel-presentation`: Multi-biome pixel tilesets and ambient particles, the animated `/tv` pixel Town Square canvas, expanded sprite animations and combat VFX, expanded Web Audio SFX and auto-ducking ambient music loops with independent TV toggles, and joined-player couch reactions with dramatic roll callout banners.

### Modified Capabilities
- `grid-combat`: Expand `Synthesized combat sound effects and animations` to include distinct weapon/Rune projectiles, AoE bursts, healing beams, death dissolve particles, crit/boss screen shake, `CRITICAL HIT!` / `NATURAL 1!` banners, and independent SFX/Music toggles.
- `town-hub`: Update `Quest Board and next delve launch` so each quest offer carries a structured `BiomeId` forwarded into the launched dungeon.

## Impact

- **`shared/`**: `BiomeId`, `CouchReactionId`, `COUCH_REACTIONS`, `DungeonGraph.biome`, `QuestOffer.biomeId`, extended `CombatActionEvent` VFX metadata (`vfxKind`, `aoeTiles`, `targetDefeated`), and new Socket.IO events (`player:react`, `tv:reaction`).
- **`server/`**: `townController` (assigning structured `biomeId` across all 5 biomes), `roomManager` (propagating quest biome into `DungeonGraph` and enforcing a `1500ms` per-player cooldown on `player:react`), `combatController` (populating VFX metadata and `targetDefeated`), and dungeon engine defaults (`sunken_crypt`).
- **`web/`**: New `web/src/canvas/biomes.ts`, `web/src/canvas/TownCanvas.tsx`, and `web/src/audio/bgm.ts`; updates to `pixelSprites.ts`, `DungeonCanvas.tsx`, `audio/sfx.ts`, `TvView.tsx`, `PlayView.tsx`, and `styles.css`. Zero new external binary assets or npm dependencies required.
