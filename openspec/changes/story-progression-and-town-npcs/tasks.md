# Tasks

## 1. Shared Lore Data, Schemas & Tavern Arena Builder

- [x] 1.1 Add `HeroTraitId`, `PartyBondId`, `CampaignNemesis`, `StoryClue`, `DilemmaChoice`, `ActiveDilemma`, `DilemmaRecord`, `ChronicleEntry`, `CampaignStoryState`, `UniqueRelicReward`, `TownNpc`, `ActiveTownDialogue`, and socket event contracts to `shared/src/types/schema.ts` and `shared/src/types/events.ts`, plus `tavern_brawl` arena typing; verify with `npm run build -w @dungeon/shared` and `npm run typecheck -w @dungeon/shared`.
- [x] 1.2 Create `shared/src/data/lore.ts` with `HERO_TRAITS`, `PARTY_BONDS`, `NEMESIS_TEMPLATES`, `UNIQUE_RELIC_TEMPLATES` (Tiers 1–4), fallback `STORY_DILEMMA_TEMPLATES`, and `ensureStoryState` helper; add unit tests confirming template coverage, unique relic stat edges, and lazy legacy-party hydration via `npx vitest run shared/`.
- [x] 1.3 Add `createTavernBrawlRoom(tier, partySize, rng, reason)` in `shared/src/engine/dungeon.ts` generating a compact `14x10` warm tavern layout with table/barrel obstacles and tier-scaled brawlers/spies; verify with unit tests in `shared/src/__tests__/dungeon.test.ts` checking bounds, walkable spawns, and enemy scaling.

## 2. Compact Story Ledger & AI Provider Extensions

- [x] 2.1 Add `buildCompactStorySummary` (~150–250 tokens), `TOWN_NPC_JSON_SCHEMA`, `buildTownNpcPrompt`, and optional `dilemma` fields on `DungeonBlueprintSchema` / `BLUEPRINT_JSON_SCHEMA` in `server/src/ai/dmPrompts.ts`, extending `OriginStoryInput`, `DungeonBlueprintInput`, and `ExplorationPromptInput`; verify via unit tests checking prompt size bounds and JSON parsing/sanitization.
- [x] 2.2 Implement `resolveTownNpc` and extended prompt handling across `server/src/ai/aiDmProvider.ts`, `geminiProvider.ts`, `localLlmProvider.ts`, `compositeProvider.ts`, and `mockAiProvider.ts` with Zod sanitization, retry/failover, and deterministic attitude-based fallbacks; verify with `npx vitest run server/src/ai/`.

## 3. Permanent Origin Story, Nemesis Escalation & Story Room Dilemmas

- [x] 3.1 Update `server/src/game/roomManager.ts` to accept and persist hero `loreTrait`/`loreHook` and host `partyBond`/`partyHook`, generate permanent `party.originStory` and seed `storyState.nemesis` only once per party, pass `buildCompactStorySummary` into `generateDungeonBlueprint` and `generateRecap`, advance Nemesis trail / handle Showdown victory relic + next-tier Nemesis spawn, and award advertised `uniqueReward` relics on special quest clear; verify with `campaign-flow` tests.
- [x] 3.2 Update `server/src/game/explorationController.ts` to pass `storySummary` into `resolveExploration`, open `room.activeDilemma` with a 15-second vote timer when examining a Story Room, implement `castDilemmaVote` (`explore:dilemma_vote`) with early resolution, tie-break to initiating hero, effect application, Chronicle logging, and Nemesis trail progression; verify with unit/integration tests covering majority win, tie-break, timeout resolution, and persistence.

## 4. Town NPC Conversations & Non-Lethal Tavern Brawl Loop

- [x] 4.1 Extend `server/src/game/townController.ts` to spawn 2–3 Chronicle-aware `TownNpc`s per visit, persist `brawlUsed` and `specialQuests` (plus gold-framed Nemesis Showdown offer once `trailProgress >= trailThreshold`), and implement the `1 Lead + 1 React` Town NPC flow (`town:npc_talk_start`, `town:npc_talk_submit`, `town:npc_react_start`, `town:npc_react_submit`, `town:npc_close`, including voice STT support) enforcing 2 exchanges per NPC and downgrading repeat `'brawl'` outcomes when `brawlUsed` is true.
- [x] 4.2 Wire `ActiveRoom.isTownBrawl` in `server/src/game/combatController.ts` and `roomManager.ts` so winning a Tavern Brawl awards bonus gold plus a forced clue/contract and returns directly to `status = 'town'`, while losing sets heroes to `1 HP` (no campaign wipe) and returns to `status = 'town'`; add end-to-end tests covering NPC quest/clue unlocks, `+1 React`, brawl win/loss recovery, and once-per-visit brawl cap.

## 5. Phone UI (`CharacterCreator`, `HostSetup`, `TownHub`, `ExplorationController`)

- [x] 5.1 Add quick-pick Hero Trait chips + optional 1-line input to `web/src/components/CharacterCreator.tsx` and Party Bond chips (including *AI Surprise Me*) + optional 1-line input to `web/src/components/HostSetup.tsx`, wired through `web/src/routes/PlayView.tsx`; verify zero-typing default starts remain unblocked and fields persist cleanly.
- [x] 5.2 Add the `Tavern` tab (NPC cards, attitude chips, voice/text input, `1 Lead + 1 React` countdown) and `Chronicle` journal drawer to `web/src/components/TownHub.tsx`, plus unique-relic previews, clue badges, and highlighted Nemesis Showdown cards on `Quests`; verify with `npm run typecheck -w @dungeon/web`.
- [x] 5.3 Add Story Room moral dilemma voting cards (live vote counts, countdown, selected state) and a Chronicle drawer button to `web/src/components/ExplorationController.tsx` and wire socket events in `web/src/routes/PlayView.tsx`; verify with `npm run typecheck -w @dungeon/web`.

## 6. TV UI & Tavern Brawl Pixel Presentation

- [x] 6.1 Add the `tavern_brawl` warm timber/lantern pixel palette and table/barrel cover rendering to `web/src/canvas/pixelSprites.ts` and `web/src/canvas/DungeonCanvas.tsx` preserving `imageSmoothingEnabled = false`; verify crisp nearest-neighbor rendering via web build.
- [x] 6.2 Update `web/src/routes/TvView.tsx` to render a compact active Nemesis trail & quest objective HUD strip, shared Story Dilemma prompt/vote overlay, and shared Town NPC dialogue card synchronized with `1 Lead + 1 React` countdowns; verify with `npm run build -w @dungeon/web`.

## 7. Integration Verification

- [x] 7.1 Run full monorepo verification (`npm run build -w @dungeon/shared`, `npm run typecheck`, `npm run lint`, `npm run build -w @dungeon/web`, and `npm test`) and confirm all test suites pass with zero TypeScript or ESLint errors.

## Workflow follow-up

- Run manual couch-play verification across `/tv` and multiple `/play` clients (party origin, Story Room dilemma vote, Town NPC talk/brawl, Nemesis Showdown).
- Archive the change with `/openspec-archive-change` after implementation and verification complete.
