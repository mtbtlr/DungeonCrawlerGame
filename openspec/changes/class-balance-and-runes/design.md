# Design

## Context

See `proposal.md` for motivation and scope. Relevant codebase constraints that shape this design:

- `shared/src/engine/combat.ts` currently uses binary `d20 + mod >= targetDefense` resolution and `manhattanDistance` for all range and adjacency checks.
- `shared/src/engine/dungeon.ts` (`buildSpawns`) places heroes at `x = 2..3` and enemies at `x = width - 5..width - 3` inside `18x12`–`22x14` rooms (`11–15` tiles apart), penalizing `Move 3–4` melee heroes with 2–4 turns of dead walking.
- `shared/src/data/classes.ts` defines `1` universal ability (`first_aid`) plus `8` abilities per class across `7` classes (`57` total today; `61` after adding four melee gap-closer Runes).
- `server/src/game/roomManager.ts` handles out-of-combat healing and `Blood Tap` Rune casts (lines ~1248–1310), while `server/src/game/combatController.ts` handles all in-combat actions and emits `CombatActionEvent` to `web/src/routes/TvView.tsx` → `web/src/canvas/DungeonCanvas.tsx`.
- `web/src/components/CharacterStatsModal.tsx`, `web/src/components/CombatController.tsx`, and `web/src/components/ExplorationController.tsx` render Rune lists on `/play`.
- White Wizard stats, weapons, ranges, and Runes must stay mechanically unchanged; Ranger and Wizard must retain full-room LOS (`range: 40`).

## Goals / Non-Goals

**Goals:**
- Make misses rare (`5%` on Natural 1) while keeping `AC`, `Magic Defense`, buffs, and `Defend` tactically impactful on every hit via Model 2 damage mitigation and overflow penetration.
- Enable `8`-way diagonal melee attacks and ability targeting (`chebyshevDistance`) without breaking clean `4`-way cardinal walking movement.
- Balance melee-only parties (e.g., `2 Fighters`) to clear dungeons smoothly at a pace comparable to caster parties (e.g., `2 Wizards`).
- Provide zero-ambiguity mechanical bonus chips and a unique geometric vector Rune glyph for every single skill across all classes (plus `First Aid Rune`).
- Flash the active skill's unique glowing Rune sigil on the TV canvas whenever any Rune is cast, both in combat and during exploration.

**Non-Goals:**
- Reworking White Wizard mechanics, weapons, or support ranges (White Wizard only receives glyphs and bonus tooltips).
- Removing or shortening Ranger/Wizard full-room LOS (`range: 40`).
- Redesigning inventory/shop economy, maze generation topology, or AI DM prompt architecture.
- Adding a separate discovery-driven Rune crafting/slotting system (queued separately in `FUTURE_IDEAS.md`).

## Decisions

### 1. Model 2 Rare-Miss Resolution & Armor Mitigation Formula
In `shared/src/engine/combat.ts` (`rollAttack`), replace binary hit/miss with a four-band impact d20 roll:

| `rawD20` (after Halfling Lucky reroll) | Outcome | Base Damage Multiplier | Armor / MagDef Mitigation |
| --- | --- | --- | --- |
| `1` | Miss (`hit: false`, `isFumble: true`) | `0%` | None |
| `2–4` | Glancing Hit (`hit: true`, `isGlancing: true`) | `75%` (`Math.round(raw * 0.75)`) | Applied |
| `5–19` | Solid Hit (`hit: true`) | `100%` | Applied |
| `20` | Critical Hit (`hit: true`, `isCrit: true`) | `2x` damage dice | **Bypassed (pierces armor)** |

Effective attacker modifier:
- `effectiveMod = (damageKind === 'magic' ? getUnitEffectiveMagic(attacker) : getUnitEffectiveAttack(attacker)) + markedBonus - closeQuartersPenalty`
- `closeQuartersPenalty = 2` when the attack is ranged (`attackRange > 1`) and any living opposing unit is within `chebyshevDistance(attacker, other) <= 1`; otherwise `0`.

Armor / Magic Defense comparison (skipped on Natural 20):
- `defenseGap = targetDefense - (effectiveMod + 6)`
  - If `defenseGap > 0`: `mitigationPercent = Math.min(45, defenseGap * 4)` (4% absorption per point, capped at 45%). `armorMitigated = Math.floor(baseDmg * mitigationPercent / 100)` with final hit damage clamped to `>= 1`.
- `overflow = effectiveMod - (targetDefense - 6)`
  - If `overflow > 0` and `defenseGap <= 0`: `bonusPenetration = Math.floor(overflow / 2)` added to damage (rewards offensive buffs like *Valor* and *Marked* even against low-defense foes).
- `Defend` stance continues to add `+4 AC`, `+2 Magic Defense`, `30%` stance damage reduction (`Math.max(1, Math.floor(scaled * 0.7))`), and MP recovery.

**Sanity checks:**
- **Lv 1 Fighter (`+7 Atk` w/ Iron Sword) vs Skeleton Guard (`AC 14`)**: `defenseGap = 14 - 13 = 1` → only `4%` absorbed, `95%` hit chance! (Previously `55%` hit chance.)
- **Lv 1 Fighter (`+7 Atk`) vs Dread Knight (`AC 15`)**: `defenseGap = 15 - 13 = 2` → `8%` absorbed; with Fighter *Defend* stance (`AC 18+4=22`) vs Dread Knight (`+6 Atk`): `defenseGap = 22 - 12 = 10` → `40%` armor absorption **plus** `30%` Defend reduction! Heavy armor feels awesome for tanking.
- **Lv 1 Wizard (`+6 Mag` after `6→5` trim) vs Skeleton Guard (`MagDef 11`)**: `overflow = 6 - 5 = 1` → `+0` bonus; with *Marked* (`+2`), `+1` bonus dmg.
- **Lv 12 Fighter (`+14 Atk`) vs Obsidian Golem (`AC 20`)**: `defenseGap = 20 - 20 = 0` → `0%` absorbed. Against a `Defending` Golem (`AC 24`): `16%` absorbed.

**Alternative considered:** Model 1 (Glancing on `defense - 5..defense - 1`, miss on `<= defense - 6`). Rejected by user in favor of Model 2 so misses are strictly rare (`5%` Nat 1) and turns stay consistently rewarding.

### 2. Chebyshev Distance for Combat Reach vs. Cardinal BFS for Walking
- Export `chebyshevDistance(a, b) = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))` in `shared/src/engine/combat.ts`.
- Use `chebyshevDistance` in `getValidEnemyTargets`, `getAoeTiles` (already square radius!), close-quarters adjacency checks, `combatController.ts` attack/Rune/adjacent-enemy checks, `CombatController.tsx` tile highlights, and enemy AI attack checks.
- Preserve `4`-way orthogonal BFS in `getReachableTiles` and `findPath` so units never squeeze diagonally between two solid corner pillars.

### 3. Heroic Melee Balance & Gap-Closer Runes (`dashRange`)
- **Base Stat Tuning (`shared/src/data/classes.ts`)**:
  - Fighter: `baseMove: 3 → 4`, `baseMp: 6 → 8`
  - Berserker: `baseMove: 4 → 5`, `baseMp: 5 → 7`
  - Paladin: `baseMove: 3 → 4`
  - Rogue: `baseMove: 5 → 6`
  - Wizard: `baseMagicBonus: 6 → 5`
  - Ranger: base stats unchanged (keeps full-room LOS; basic weapon dice lightened)
  - White Wizard: **completely unchanged**
- **New Gap-Closer Runes (`dashRange` on `AbilityDef`)** — added at Lv 1 so melee heroes feel dynamic from the very first fight (`61` total Runes across the game):
  - Fighter: `charge_strike` — **Charge Rune** (`dashRange: 4`, `1 MP`, physical `1d10+3`, `range: 1`, self `+1 AC` brief momentum ward or pure strike)
  - Berserker: `leap_cleave` — **Leap Rune** (`dashRange: 4`, `1 MP`, physical `2d6+3`, `range: 1`)
  - Paladin: `vanguard_lunge` — **Vanguard Rune** (`dashRange: 3`, `2 MP`, magic `2d6+3` vs MagDef, `range: 1`)
  - Rogue: `shadow_blink` — **Blink Rune** (`dashRange: 4`, `1 MP`, physical `2d6+3`, `range: 1`, `ignoresEnemyCollision: true`)
- **Gap-Closer Execution Rule (`findDashLandingTile`)**:
  - Target must be a living enemy within `chebyshevDistance(hero, target) <= dashRange + 1` and there must exist at least one open tile `t` 8-way adjacent to `target` (`chebyshevDistance(t, target) === 1`) reachable via `getReachableTiles` with `moveRangeOverride = dashRange` (or already standing adjacent to `target`).
  - Pick the reachable landing tile with shortest path distance from `hero` (tie-break: orthogonal adjacency first, then closest to `target`).
  - Emits a `move` action event (if moved) followed immediately by the Rune `ability` action event (with `abilityId`, `runeName`, and Model 2 roll).
  - If blocked/encircled, reject cleanly without consuming MP or turn action.
- **Tightened Room Spawns (`shared/src/engine/dungeon.ts`)**:
  - Shift `enemySpawns` closer to center-right (`Math.round(width * 0.58)` to `Math.round(width * 0.66)`, clamped away from obstacles and perimeter walls via a helper `findNearestOpenSpawn`) so heroes on `x = 2..3` start `7–9` tiles away instead of `11–15` tiles away.
- **Weapon Dice Rebalancing (`shared/src/data/items.ts`)**:
  - Scale melee weapons upward across Tiers 1–4 (e.g., Tier 1 Iron Sword `1d8+1 → 1d10+2`, Great Axe `1d10+1 → 2d6+2`, Warhammer `1d8+1 → 1d10+2`, Twin Daggers `1d6+2 → 1d8+2`, with matching proportional bumps to uncommon and Tier 2–4 melee weapons).
  - Lighten Ranger & Wizard zero-MP basic weapons (e.g., Tier 1 Longbow `1d8+1 → 1d6+1`, Hawkeye Bow `1d10+2 → 1d8+1`, Ash Staff `1d6+1 → 1d4+1`, Ember Rod `1d8+2 → 1d6+1`, scaling proportionally across Tiers 2–4).
  - Leave White Wizard weapons (`oak_wand`, `celestial_scepter`, and Tier 2–4 White Wizard wands/staves) **unchanged**.
- **Narrowed Monster AC vs. MagDef Spread (`shared/src/data/monsters.ts`)**:
  - Keep archetype identity (Armored still higher AC than MagDef; Caster still higher MagDef than AC) while pulling extreme Tier 1–4 outliers closer (e.g., Tier 1 Skeleton Guard `AC 16/MagDef 9 → AC 14/MagDef 11`, Dread Knight `AC 17/MagDef 11 → AC 15/MagDef 13`, Crypt Acolyte `AC 11/MagDef 14 → AC 12/MagDef 13`, Bone Overlord `AC 13/MagDef 15 → AC 13/MagDef 14`; proportional narrowing across Tiers 2–4).

### 4. Unique Geometric Rune Glyph Registry & Dual SVG/Canvas Renderer
- Add `shared/src/data/runes.ts` defining `RUNE_GLYPHS: Record<string, RuneGlyphDef>` covering **every** ability ID (`first_aid` + all `60` class Runes = `61` entries).
- Each `RuneGlyphDef` uses normalized `0..100` vector stroke primitives (`lines: Array<[x1, y1, x2, y2]>`, optional `circles`, `polygon`, `color`, `glowColor`, `motifName`).
- A pure vector schema works identically in:
  1. **React Phone UI** (`web/src/components/RuneGlyph.tsx`): crisp inline `<svg viewBox="0 0 100 100">` icon tinted with `glyph.color`.
  2. **HTML5 TV Canvas** (`web/src/canvas/pixelSprites.ts` → `drawRuneFlashOverlay`): strokes the exact same normalized primitives with expanding scale, radial outer ring, glowing shadow, and the Rune's title underneath.
- Automated unit test asserts: (a) every ability in `CLASS_DEFS` has an entry in `RUNE_GLYPHS`, and (b) every entry's canonical path fingerprint is **strictly unique** (zero collisions).

### 5. TV Rune Flash Lifecycle (Combat & Exploration)
- Extend `CombatActionEvent` in `shared/src/types/combat.ts` with `abilityId?: string` and `runeName?: string`.
- In `combatController.ts`: attach `abilityId` and `runeName` on every Rune cast (`ability`, `heal`, `buff`, `utility`/Blood Tap).
- In `roomManager.ts`: when a player casts an out-of-combat healing or Blood Tap Rune, call `this.emitter.emitActionEvent(room, { ... kind: 'heal' | 'buff', actorId: 'hero:' + caster.id, abilityId: ability.id, runeName: ability.name, label: ability.name, durationMs: 850 })` so `TvView.tsx` picks it up through the exact same `combat:event` listener with zero new socket event types needed!
- In `DungeonCanvas.tsx`: when `anim?.event.abilityId` is present, draw the centered glowing `drawRuneFlashOverlay` over the room (`~800ms`: rapid ease-out scale-in `0..0.2`, pulsing luminous hold `0.2..0.7`, clean fade-out `0.7..1.0`).

### 6. Structured Rune Bonus Chips Formatter
- Export `formatAbilityBonusChips(ability: AbilityDef, signatureRank?: number): RuneBonusChip[]` in `shared/src/data/runes.ts`, returning typed badges (`tone: 'damage' | 'magic' | 'heal' | 'buff' | 'range' | 'cost' | 'trade'`, `label: string`):
  - MP cost (`1 MP`, `0 MP`)
  - Damage / Heal dice + kind (`1d10+3 Phys`, `2d6+3 Mag vs MagDef`, `Heal 1d6+4`)
  - Range / Area (`Melee 8-way`, `Dash 4 + Strike`, `Full-Room LOS`, `Range 5`, `3x3 AoE`, `Adjacent 3x3`, `Party`, `Self`)
  - Buff/Debuff mods & duration (`+2 AC · 1r`, `Marked -2 AC · 2r`, `Taunt 2`)
  - Trade/Utility (`-5 HP → +4 MP`, `Revives`, `Twinable`)
- Render chips consistently on `CombatController.tsx`, `ExplorationController.tsx`, and `CharacterStatsModal.tsx`.

## Risks / Trade-offs

- **[Risk] Armor mitigation makes high-AC heroes nearly unkillable vs. low-tier monsters** → Mitigation: Hard cap armor absorption at `45%` and keep minimum hit damage at `1`; Boss crits (`Nat 20`) bypass armor completely so fights remain tense.
- **[Risk] Tighter enemy spawns could make casters slightly more vulnerable to Turn 1 rushes** → Mitigation: `7–9` tile separation keeps casters outside a `Move 3–4` enemy's Turn 1 melee swing while still letting `Dash 4` melee heroes engage right away; close-quarters penalty (`-2`) only triggers when an enemy actually reaches adjacency.
- **[Risk] Existing tests asserting binary miss on `rawD20 = 6` or Manhattan-only adjacency will fail after Model 2 & Chebyshev changes** → Mitigation: Update those targeted unit tests in Task 6 and add explicit Model 2 (miss/glancing/solid/crit/armor/CQ), Chebyshev diagonal, gap-closer, Rune uniqueness, and `2 Fighters` vs `2 Wizards` simulation tests.
- **[Risk] Out-of-combat `combat:event` might confuse TV combat audio/banner state** → Mitigation: `TvView.tsx` only displays crit/fumble banners when `isCrit`/`isFumble` is set and plays a soft Rune shimmer / heal cue for out-of-combat `abilityId` events.
