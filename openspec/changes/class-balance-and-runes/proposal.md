# Proposal

## Why

Playtesting showed a sharp imbalance between party compositions: two Wizards can clear a dungeon comfortably while two Fighters struggle heavily. Three systemic issues drive this gap: (1) binary d20-vs-AC resolution causes melee classes to whiff 45–50% of their swings against armored Tier 1 enemies and bosses while Wizards hit 85–95% of the time against lower Magic Defense; (2) `11–15` tile starting separation forces low-Move melee heroes to spend 2–4 dead turns walking while full-room ranged/caster heroes attack on Turn 1; and (3) melee weapons and Runes deal equal or lower damage than ranged equivalents with unclear stat bonuses and no distinct visual Rune identity.

## What Changes

- **Model 2 rare-miss attack resolution with armor mitigation**: Replace binary hit/miss rolls with an impact d20 roll where only a Natural 1 misses (`0` dmg; Halfling Lucky still rerolls), `2–4` are Glancing Hits (`75%` base damage), `5–19` are Solid Hits (`100%` base damage), and Natural 20 crits deal `2x` dice while piercing all armor mitigation. Target `AC` / `Magic Defense` absorbs damage when ahead of attacker bonus (capped at `45%`) and yields bonus penetration damage when attacker bonus pulls ahead. Close-quarters penalty (`-2`) applies to ranged/spell attacks while a living enemy is adjacent.
- **Eight-way diagonal attacks & reach**: Switch weapon range, Rune range, adjacent-enemy AoE, close-quarters checks, and enemy AI attack checks to Chebyshev distance (`max(|dx|, |dy|)`) so `range: 1` hits all 8 surrounding tiles including diagonals while tile walking remains clean 4-way cardinal movement.
- **Heroic melee balance (Option A + all three pillars, White Wizard unchanged)**:
  - Increase melee base Move (Fighter `3 → 4`, Paladin `3 → 4`, Berserker `4 → 5`, Rogue `5 → 6`) and tighten enemy spawn positions closer to center-right so frontliners engage on Turn 1–2.
  - Add a **Gap-Closer Rune** (`dashRange`) for each melee class—**Charge Rune** (Fighter), **Leap Rune** (Berserker), **Vanguard Rune** (Paladin), and **Blink Rune** (Rogue)—that dashes onto the nearest open 8-way adjacent tile and strikes in one action.
  - Increase melee weapon and Rune damage dice above ranged equivalents across Tiers 1–4, and bump Fighter (`6 → 8`) and Berserker (`5 → 7`) base MP for sustainable dungeon clears.
  - Keep full-room LOS (`range: 40`) on Ranger and Wizard, lighten zero-MP ranged basic weapon dice, trim Wizard `baseMagicBonus` (`6 → 5`), and narrow extreme monster AC-vs-Magic-Defense spreads across Tiers 1–4.
  - Keep **White Wizard** mechanically unchanged (stats, weapons, ranges, and Runes stay as-is; it still gains unique Rune glyphs and bonus tooltips).
- **Structured Rune & skill bonus tooltips**: Display concise mechanical bonus chips (dice & damage kind, range/area, exact buff/debuff modifiers & round durations, HP/MP trade, and MP cost) directly on every Rune button in combat, exploration, and character inspection.
- **Unique geometric Rune sigil per skill & TV Rune Flash VFX**: Assign a distinct vector Rune glyph and elemental accent color to every ability across all seven classes plus universal `First Aid Rune`, render it on phone Rune buttons, and flash an expanding glowing Rune sigil overlay (~`800ms`) with the Rune's glyph and name on the TV dungeon canvas whenever any Rune is cast (in combat or exploration).

## Capabilities

### New Capabilities
<!-- None; all changes refine and extend existing combat, progression, and presentation capabilities. -->

### Modified Capabilities
- `grid-combat`: Replace binary d20 hit/miss with Model 2 rare-miss impact resolution + armor mitigation and close-quarters ranged penalty; add 8-way diagonal attack/ability reach (Chebyshev); add melee gap-closer dash-and-strike Runes.
- `characters-and-progression`: Rebalance melee vs. ranged/caster classes (mobility, gap-closers, MP sustain, weapon/Rune dice, monster AC/MagDef parity, keeping full-room LOS and White Wizard unchanged); add structured Rune bonus tooltips and a unique geometric Rune sigil per skill.
- `pixel-presentation`: Add TV Rune Flash sigil VFX for every Rune cast (combat and out-of-combat) using the skill's unique glyph and title, plus absorbed-armor damage feedback in combat popups/log.

## Impact

- **Shared (`@dungeon/shared`)**:
  - `shared/src/types/schema.ts` (`AbilityDef.dashRange`)
  - `shared/src/types/combat.ts` (`AttackRollResult` mitigation/glancing/CQ fields; `CombatActionEvent` `abilityId` & `runeName`)
  - `shared/src/engine/combat.ts` (`chebyshevDistance`, Model 2 `rollAttack`, close-quarters penalty, dash helper)
  - `shared/src/engine/dungeon.ts` (`buildSpawns` tightened enemy spawn distance, obstacle-checked)
  - `shared/src/data/classes.ts` (melee Move/MP bumps, Wizard magic bonus trim, 4 melee gap-closer Runes, melee Rune dice)
  - `shared/src/data/items.ts` (melee vs. ranged weapon dice rebalancing across Tiers 1–4)
  - `shared/src/data/monsters.ts` (narrowed AC vs. Magic Defense spreads across Tiers 1–4)
  - `shared/src/data/runes.ts` (new unique geometric Rune glyph registry & `formatAbilityBonusChips` tooltip formatter)
- **Server (`@dungeon/server`)**:
  - `server/src/game/combatController.ts` (Chebyshev range/AoE, gap-closer dash+strike execution, Model 2 log lines with absorbed damage, emit `abilityId`/`runeName` on Rune casts)
  - `server/src/game/explorationController.ts` / `server/src/game/roomManager.ts` (emit TV Rune Flash event on out-of-combat Rune casts)
- **Web (`@dungeon/web`)**:
  - `web/src/components/RuneGlyph.tsx` (new crisp SVG glyph & bonus chip components)
  - `web/src/components/CombatController.tsx` (Chebyshev target highlights, dash-target highlights, Rune glyphs + bonus chips)
  - `web/src/components/ExplorationController.tsx` (Rune glyphs + bonus chips)
  - `web/src/components/CharacterStatsModal.tsx` (character inspection Rune glyphs + bonus chips)
  - `web/src/routes/PlayView.tsx` (wire character/Rune inspection)
  - `web/src/canvas/DungeonCanvas.tsx` & `web/src/canvas/pixelSprites.ts` (TV Rune Flash glowing sigil overlay on combat & exploration Rune casts)
  - `web/src/routes/TvView.tsx` (wire out-of-combat Rune Flash events into canvas animation state)
- **Tests**: Update existing combat/class/item unit tests for Model 2 & diagonal reach, add Rune glyph uniqueness tests, and add a `2 Fighters` vs `2 Wizards` simulation balance test.
