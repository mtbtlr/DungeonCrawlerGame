# Tasks

## 1. Shared Schemas, Tiers 2–4 Content & 20-Level Engine (`shared/`)

- [x] 1.1 Add `'town'` to `SessionStatus`, widen `MvpDurationSchema` to `SessionDurationSchema` (`30 | 60 | 120 | 240 | 0`), add optional campaign fields on `PartyDoc` (`memberUids`, `completedDungeons`, `tier`), and define `TownState`, `ShopListing`, `QuestOffer`, and new socket events (`host:list_saved`, `host:pause_save`, `host:resume_session`, `town:inn_rest`, `town:buy_item`, `town:sell_item`, `town:select_quest`, `town:set_ready`, `town:embark`, `lobby:select_perk`) in `shared/src/types/`. Verify `npm run typecheck -w @dungeon/shared` passes.
- [x] 1.2 Expand all 7 classes in `shared/src/data/classes.ts` with Tier 2–4 Runes (Levels 6–19), Perk Choices #2 (Lv 8), #3 (Lv 12), and #4 (Lv 16), Signature Upgrades II (Lv 10) & III (Lv 15), and Level 20 Ultimate Runes. Add unit tests verifying every class has valid unlock levels, perks at Lv 4/8/12/16, and a Lv 20 Ultimate; verify `npm test` passes for `@dungeon/shared`.
- [x] 1.3 Add Tier 2–4 weapons, armor (preserving AC vs. Magic Defense tradeoffs), trinkets, and upgraded consumables (`greater_health_potion`, `greater_mana_vial`, `elixir_of_renewal`, `storm_flask`) in `shared/src/data/items.ts`, plus pricing/sell-value helpers and `getPartyTier(avgLevel)`. Verify unit tests cover tier filtering and buy/sell prices.
- [x] 1.4 Add Tier 2–4 monsters and bosses across all four archetypes (`armored`, `skirmisher`, `brute`, `caster`) in `shared/src/data/monsters.ts`, and update `generateDungeonGraph` & `shouldSteerToBoss` in `shared/src/engine/dungeon.ts` for `2h` (8–10 rooms), `4h` (12–15 rooms), unbounded `Multiday` (never forces 80% cutoff), and tier-matched enemy/boss pools. Verify dungeon sizing and Multiday steering unit tests pass.
- [x] 1.5 Add `createCharacterAtLevel`, queued `pendingPerkLevels` calculation on level-up (for Lv 4/8/12/16), and Lv 10/15/20 `signatureRank` progression in `shared/src/engine/stats.ts` and `shared/src/engine/combat.ts`. Verify unit tests cover multi-level jumps, drop-in hero scaling, and queued perk milestones.

## 2. Persistent Parties, Pause/Save Snapshots & AI Recaps (`server/`)

- [x] 2.1 Extend `GameSessionDoc` in `server/src/persistence/store.ts` with optional snapshot fields (`pausedFromStatus`, `heroPositions`, `combat`, `originStory`, `recapText`, `selectedQuestId`, `partyName`) and add `listPartiesByMemberUid`, `listPausedSessionsByHost`, and `getCharactersByIds` to both `InMemoryStore` and `FirestoreStore`. Verify store unit tests cover saving, listing, and hydrating paused sessions and multi-dungeon parties.
- [x] 2.2 Add `generateRecap(input)` to `AiDmProvider` (`server/src/ai/aiDmProvider.ts`), `MockAiDmProvider`, and `GeminiAiDmProvider` (with deterministic fallback on timeout or API error) producing a 3–4 sentence *"Previously on Rune Masters..."* summary from `campaignLog`, room state, and recent log entries. Verify `geminiProvider.test.ts` covers both live JSON/text success and timeout fallback.

## 3. Town Hub Controller, Drop-In Level Matching & Pause/Resume (`server/src/game/`)

- [x] 3.1 Create `server/src/game/townController.ts` with deterministic seeded per-player Market generation (`shopSeed + classId + tier`), atomic `buyItem` and `sellItem`, `innRest` (100% HP/MP, clears Downed, resets `relentlessUsedInDungeon`, zero ambush), and 3-offer Quest Board generation (`selectQuest`, `setReady`, `embark`). Add unit tests covering concurrent purchases by two players, insufficient gold rejection, selling unequipped items, and Inn full restore.
- [x] 3.2 Update `server/src/game/roomManager.ts` and `combatController.ts` to: track `pendingPerkLevels: Record<string, number[]>`, handle `'visit_town'` on victory (appending to `party.campaignLog` and unlocking `townState`), auto-match drop-in heroes via `createCharacterAtLevel` when joining a leveled party (gating `lobby:set_ready` until all perks are chosen), and wire `host:list_saved`, `host:pause_save` (clearing active timers cleanly), and `host:resume_session` (triggering AI recap TTS on `/tv`). Verify unit tests cover drop-in perk gating and pause/resume timer hygiene.

## 4. TV & Phone UI (`web/`)

- [x] 4.1 Update `web/src/components/HostSetup.tsx` to offer `30m`, `1h`, `2h`, `4h`, and `Multiday` session lengths plus a **Saved Parties / Paused Sessions** picker wired to `host:list_saved` and `host:resume_session`. Verify `npm run typecheck -w @dungeon/web` passes.
- [x] 4.2 Add a shared pixel **Town Square** view in `web/src/routes/TvView.tsx` (Inn lantern, Market stall, Quest Board, party heroes, and campaign log summary) and a Host **Pause & Save** control plus `"Previously on Rune Masters..."` recap banner on resume. Verify `TvView` builds cleanly and renders `'town'`, `'paused'`, and recap states.
- [x] 4.3 Create `web/src/components/TownHub.tsx` with phone tabs for **Inn** (party HP/MP restore button), **Market** (simultaneous Buy/Sell using `itemStats` chips & descriptions), and **Quest Board** (quest cards, duration/difficulty picker, Ready/Embark controls), and wire it into `web/src/routes/PlayView.tsx` alongside queued **Multi-Perk Selector** modals for both lobby drop-in and post-fight level-ups. Verify `npm run build -w @dungeon/web` succeeds.

## 5. End-to-End Integration Verification

- [x] 5.1 Extend `server/src/__tests__/e2e-flow.test.ts` (or add `server/src/__tests__/campaign-flow.test.ts`) to cover: dungeon victory → `visit_town` → Inn 100% restore → two players buying/selling simultaneously in Market → Quest Board launch into Tier 2 dungeon → mid-dungeon `host:pause_save` → `host:resume_session` with recap → new friend drop-in matched to party level with multi-perk selection. Run `npm run build`, `npm run typecheck`, `npm run lint`, and `npm test` and confirm all exit `0`.
- [x] 5.2 Run `openspec validate "campaigns-and-progression" --strict` and verify all specs, design, and tasks remain consistent with zero errors.
