# Design

## Context

See `proposal.md` for motivation and scope. Rune Masters already renders dungeon arenas and phone mini-grids on an HTML5 2D canvas (`DungeonCanvas.tsx` + `pixelSprites.ts`) with `imageSmoothingEnabled = false`, synthesizes basic combat audio via Web Audio (`web/src/audio/sfx.ts`), and communicates room snapshots/events over Socket.IO. All visual and audio upgrades should stay strictly self-contained (zero external binary assets or new npm packages) so builds remain fast and reliable on Smart TVs and mobile browsers.

## Goals / Non-Goals

**Goals:**
- Drive all dungeon tile, wall, door, prop, and ambient particle visuals from a structured `BiomeId` shared across server and clients.
- Replace the static `/tv` Town Hub header area with an animated 2D pixel Town Square canvas reusing existing hero sprite routines and live player status badges.
- Upgrade sprite animation and combat VFX directly from existing `combat:action_event` broadcasts with zero extra network round-trips.
- Provide expanded SFX cues and lightweight retro synth BGM loops with smooth TTS auto-ducking and independent `TTS` / `SFX` / `Music` toggles on `/tv`.
- Add joined-player couch reactions with server-side rate limiting and dramatic `CRITICAL HIT!` / `NATURAL 1!` TV banners.

**Non-Goals:**
- Production Cloud Run deployment, Redis adapter, CDN caching, or rate-limiting middleware beyond reaction cooldown (deferred to `deploy`).
- Spectator-only room joins (only joined players with active sockets can send reactions).
- Pre-recorded MP3/PNG sprite sheets (procedural pixel rendering and Web Audio keep bundle size minimal and crisp at any DPI).

## Decisions

### 1. Structured `BiomeId` & Biome Palette Registry (`shared/` + `web/src/canvas/biomes.ts`)
- Add `BiomeId = 'sunken_crypt' | 'lava_vault' | 'frozen_sanctum' | 'mossy_ruins' | 'astral_spire'` and `BiomeIdSchema` in `shared/src/types/schema.ts`.
- Add `biomeId: BiomeId` on `QuestOffer` and optional `biome?: BiomeId` on `DungeonGraph` (defaulting to `'sunken_crypt'` when absent so saved sessions remain compatible).
- Define `BIOME_PALETTES: Record<BiomeId, BiomePalette>` in `web/src/canvas/biomes.ts` holding floor/wall/door hex ramps, moss/crack accents, ambient background tint, and particle config (kind, colors, drift velocity, max count).
- *Alternative considered*: Mapping biome by regex on quest title/biome string — rejected as fragile and hard to type-check.

### 2. Animated Pixel Town Square (`web/src/canvas/TownCanvas.tsx`)
- Create a dedicated `TownCanvas.tsx` rendered above compact quest offer cards in `TvView.tsx`'s `status === 'town'` branch.
- Draws a cobblestone plaza with sky/twilight backdrop, the Crimson Hearth Inn (warm flickering lantern + rising chimney smoke pixels), Market stall (awning + lantern + crates), wooden Quest Board (pinned scrolls), and each hero using `drawHeroSprite` with idle breathing, hero nameplates, and live `READY` / `IN TOWN` / `OFFLINE` status badges.
- *Alternative considered*: Overloading `DungeonCanvas.tsx` with a Town mode — rejected to keep dungeon grid/combat math cleanly separated from diorama rendering.

### 3. Extended Combat VFX & Sprite Animations (`CombatActionEvent` + `pixelSprites.ts`)
- Extend `CombatActionEvent` in `shared/src/types/combat.ts` with optional metadata:
  - `vfxKind?: 'slash' | 'arrow' | 'fire' | 'ice' | 'arcane' | 'holy' | 'aoe'`
  - `aoeTiles?: TileCoord[]`
  - `targetDefeated?: boolean`
- `CombatController` populates `vfxKind` from weapon/ability/damage kind, `aoeTiles` for AoE Runes, and `targetDefeated` when an enemy hits `<= 0` HP.
- `pixelSprites.ts` adds subtle idle breathing bob, walk-cycle leg swing during `move` events, melee cleave arcs, shaped arrow/fire/ice/arcane bolts, AoE pulse rings, healing light columns, and pixel dissolve particle bursts on `targetDefeated`. `DungeonCanvas.tsx` triggers a damped pixel screen-shake offset on `isCrit` or boss hits.
- *Alternative considered*: Separate VFX socket events — rejected because piggybacking optional fields onto `combat:action_event` preserves exact audio/visual synchronization with zero extra round-trips.

### 4. Modular Web Audio Engine (`web/src/audio/sfx.ts` + `web/src/audio/bgm.ts`)
- Extend `sfx.ts` with `playUiSfx(kind: 'level_up' | 'dice_roll' | 'coin' | 'chest' | 'door' | 'boss_intro' | 'reaction')` sharing the existing lazy `AudioContext`, gated by an independent `sfxMuted` check.
- Create `web/src/audio/bgm.ts` exposing a `BgmController` with step-sequenced Web Audio oscillators for `'town' | 'explore' | 'boss' | null` tracks at low ambient gain, smooth linear/exponential gain ducking (`setDucked(true/false)`) while DM TTS plays, clean interval/node teardown on track change or unmount, and an independent `musicMuted` flag.
- `TvView.tsx` tracks `ttsMuted`, `sfxMuted`, and `musicMuted` independently and drives `BgmController` from `snapshot.status` + boss-room presence, calling `playUiSfx` on log/event transitions (`explore:skill_check`, `combat:victory` level-ups, `room:log` loot/coin cues, room changes, boss combat start, and `tv:reaction`).
- *Alternative considered*: External OGG/MP3 loops — rejected to avoid hosting assets, buffering delays, and licensing concerns.

### 5. Joined-Player Couch Reactions & Callout Banners
- Define `CouchReactionId = 'sword' | 'fire' | 'party' | 'shock' | 'skull' | 'shield'` and `COUCH_REACTIONS` constant in `shared/src/types/events.ts`.
- Add Socket.IO events `'player:react'` (`(data: { roomCode: string; reactionId: CouchReactionId }, cb: (res: ActionAck) => void)`) and `'tv:reaction'` (`{ id, uid, speakerName, reactionId, emoji, label, timestamp }`).
- Track `lastReactionMs: Map<string, number>` on `ActiveRoom` in `server/src/game/types.ts`, rejecting repeats within `1500ms` (with a friendly error toast/ack) and requiring the sender to be a joined player in `room.players`.
- `PlayView.tsx` displays a compact single-row reaction bar during active phases (`town`, `exploring`, `combat`, `origin`), with a local disabled pulse matching the cooldown.
- `TvView.tsx` renders up to 8 simultaneous floating reaction bubbles (CSS keyframe float + fade) and brief dramatic `CRITICAL HIT!` / `NATURAL 1!` banners whenever `combat:action_event` carries `isCrit` or `isFumble`.

## Risks / Trade-offs

- **[Risk] Smart TV canvas CPU overhead from particles and animations** → Mitigation: Cap ambient particles at `<= 40` per canvas and dissolve particles at `<= 24` per defeat; use integer `fillRect` pixel operations with zero heavy blur filters.
- **[Risk] Web Audio oscillator leaks or browser autoplay suspension** → Mitigation: Reuse one `AudioContext`, stop/clear the BGM scheduler cleanly on mute/track swap/unmount, and gracefully no-op until the existing `Unlock Audio` button resumes audio.
- **[Risk] Saved sessions missing `DungeonGraph.biome` or `QuestOffer.biomeId`** → Mitigation: Keep `biome` optional on `DungeonGraph` and `biomeId` defaulted in `townController` / renderer (`'sunken_crypt'`).
- **[Risk] Reaction spam obscuring the TV combat grid** → Mitigation: Enforce `1500ms` per-player server cooldown, cap active floating bubbles at 8, and float them along the lower-left/right edge outside the center arena focus.
