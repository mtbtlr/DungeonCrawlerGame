# Tasks

## 1. Shared Schema, Model 2 Combat Engine & Diagonal Reach

- [x] 1.1 Extend `AbilityDef` in `shared/src/types/schema.ts` with optional `dashRange?: number`, extend `AttackRollResult` in `shared/src/types/combat.ts` with optional `isGlancing`, `armorMitigated`, `mitigationPercent`, and `closeQuartersPenalty`, and extend `CombatActionEvent` with optional `abilityId` and `runeName`; verify with `npm run typecheck`.
- [x] 1.2 Add `chebyshevDistance(a, b)` and `findDashLandingTile(actor, target, dashRange, state, options)` in `shared/src/engine/combat.ts`, switch `getValidEnemyTargets` to Chebyshev distance while keeping `getReachableTiles` / `findPath` 4-way cardinal, and add an optional `moveRangeOverride` parameter to `getReachableTiles`; verify via unit tests covering diagonal attacks and obstacle-respecting cardinal walking.
- [x] 1.3 Rewrite `rollAttack` in `shared/src/engine/combat.ts` to implement Model 2 rare-miss resolution (Nat 1 miss, 2–4 Glancing 75%, 5–19 Solid 100%, Nat 20 Crit 2x dice piercing armor), AC/Magic Defense armor mitigation (4% per point above `attackerBonus + 6`, capped at 45%, min 1 dmg), overflow penetration (`+1` per 2 points above `targetDefense - 6`), and `-2` Close-Quarters Penalty for ranged attacks when a living enemy is Chebyshev-adjacent; update and expand `shared/src/__tests__/combat-engine.test.ts` (including Halfling Lucky reroll and Nat 20 armor pierce) and verify with `npm test -w @dungeon/shared`.

## 2. Class, Item, Monster & Spawn Rebalancing + Gap-Closer Runes

- [x] 2.1 Update `shared/src/data/classes.ts`: bump Fighter (`Move 3→4`, `MP 6→8`), Berserker (`Move 4→5`, `MP 5→7`), Paladin (`Move 3→4`), Rogue (`Move 5→6`), trim Wizard `baseMagicBonus` (`6→5`), add Lv 1 gap-closer Runes (`charge_strike`, `leap_cleave`, `vanguard_lunge`, `shadow_blink`) with `dashRange`, raise melee Rune damage dice above ranged equivalents, and leave White Wizard completely unchanged; verify `shared/src/__tests__/classes-races.test.ts` passes after updating any affected assertions.
- [x] 2.2 Rebalance weapons in `shared/src/data/items.ts` across Tiers 1–4 (stronger melee dice, lighter zero-MP Ranger/Wizard ranged basic dice preserving `range: 40`, White Wizard wands/scepters unchanged) and narrow extreme AC-vs-Magic-Defense spreads in `shared/src/data/monsters.ts` across Tiers 1–4 while preserving archetype roles; verify `shared/src/__tests__/items-monsters.test.ts` passes.
- [x] 2.3 Tighten `buildSpawns` enemy spawn positions in `shared/src/engine/dungeon.ts` closer to center-right (~`58%–66%` room width) with obstacle-safe nearest-open-tile clamping so melee heroes engage on Turn 1–2; verify with `shared/src/__tests__/dungeon.test.ts` (or equivalent dungeon unit tests) confirming zero spawns overlap walls/obstacles and separation is `<= 9` tiles in standard rooms.

## 3. Unique Rune Glyph Registry & Bonus Tooltip Formatter

- [x] 3.1 Create `shared/src/data/runes.ts` defining `RuneGlyphDef`, `RUNE_GLYPHS` covering all `61` abilities (`first_aid` + all 7 classes including the 4 gap-closer Runes) with strictly unique vector stroke geometry and elemental accent colors, `getRuneGlyph(abilityId)`, and `formatAbilityBonusChips(ability, signatureRank?)`, and export them from `shared/src/index.ts`; verify with a new `shared/src/__tests__/runes.test.ts` asserting 100% ability coverage, zero duplicate glyph signatures, and accurate bonus chip formatting.

## 4. Server Combat/Exploration Controller Updates & Out-of-Combat Rune Flash

- [x] 4.1 Update `server/src/game/combatController.ts` to use `chebyshevDistance` for weapon attacks, Rune targeting, adjacent-enemy AoEs, close-quarters penalty detection, and enemy AI attack range; execute `dashRange` gap-closer Runes (move to `findDashLandingTile`, emit `move` event, immediately strike, reject cleanly if blocked); include absorbed armor damage and Glancing/Close-Quarters details in combat log lines; and attach `abilityId` and `runeName` on every emitted Rune `CombatActionEvent`; update/add tests in `server/src/game/__tests__/combatController.test.ts` and verify with `npm test -w @dungeon/server`.
- [x] 4.2 Update out-of-combat Rune casting in `server/src/game/roomManager.ts` (around line 1248) so healing and `Blood Tap` Runes emit a `CombatActionEvent` carrying `abilityId`, `runeName`, and `durationMs: 850` for TV Rune Flash playback; verify with an assertion in `server/src/__tests__/e2e-flow.test.ts` or `explorationController.test.ts`.

## 5. Web Phone Tooltips/Glyphs & TV Rune Flash VFX

- [x] 5.1 Create `web/src/components/RuneGlyph.tsx` providing crisp SVG `<RuneGlyphIcon>` and `<RuneBonusChips>` components consuming `getRuneGlyph` and `formatAbilityBonusChips` from `@dungeon/shared`, and add compact chip styling in `web/src/styles.css`; verify with `npm run typecheck -w @dungeon/web`.
- [x] 5.2 Integrate `<RuneGlyphIcon>` and `<RuneBonusChips>` into `web/src/components/CombatController.tsx` (also switching enemy target highlights to `chebyshevDistance` and highlighting `dashRange + 1` targets for gap-closer Runes), `web/src/components/ExplorationController.tsx`, and `web/src/components/CharacterStatsModal.tsx`; verify with `npm run build -w @dungeon/web`.
- [x] 5.3 Add `drawRuneFlashOverlay` in `web/src/canvas/pixelSprites.ts` rendering the glowing, expanding unique vector Rune sigil + Rune title (~`800ms` scale-in, pulse, fade-out), trigger it from `web/src/canvas/DungeonCanvas.tsx` whenever `activeAction.event.abilityId` is set, and ensure `web/src/routes/TvView.tsx` routes both combat and exploration `combat:event` Rune Flash events into `activeAction` without showing false crit/fumble banners; verify with a unit test covering glyph stroke lookup / flash progress math and `npm run build -w @dungeon/web`.

## 6. Integration & Balance Verification

- [x] 6.1 Add a deterministic combat simulation test comparing a `2 Fighters` party vs. a `2 Wizards` party across standard Tier 1 rooms (including an Armored Skeleton Guard encounter and a Boss encounter) confirming both compositions clear reliably with comparable round counts and low miss rates (`~5%`); run and verify with `npm test`.
- [x] 6.2 Run full workspace checks (`npm run typecheck; npm run lint; npm run build; npm test`) and verify every command exits `0` with zero errors.
