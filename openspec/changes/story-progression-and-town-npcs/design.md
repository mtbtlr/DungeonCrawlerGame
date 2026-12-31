# Design

## Context

See `proposal.md` for motivation. Three current architectural gaps break story continuity in Rune Masters:
1. `buildExplorationUserPrompt` omits `dungeonLore`, `questObjective`, and discovered `storyBeat` clues—only passing the last 6 log lines (wiped out by a single combat).
2. `roomManager.ts` calls `generateOriginStory` on every dungeon start (overwriting `party.originStory`) and never passes `party.campaignLog` to `generateDungeonBlueprint`.
3. `TownController` manages Inn, Market, and static Quest Board offers with no NPC scene, no clue/relic quest hooks, and no return-to-Town combat loop.

Additionally, local AI Node inference (`qwen3.5:9b`) runs with bounded `num_ctx` (`2048` interactive / `4096` blueprint), so narrative memory must be compact and structured rather than raw transcript dumps.

## Goals / Non-Goals

**Goals:**
- Keep serialized AI story context under ~150–250 tokens via a single compact Campaign Story Ledger summary helper.
- Make every feature work seamlessly with local Ollama, cloud Gemini, and deterministic Mock fallbacks.
- Preserve backward compatibility with existing in-memory and Firestore `PartyDoc`/`CharacterDoc` saves using optional fields + lazy hydration.
- Reuse existing multiplayer rhythms (`1 Lead + 1 React` 3-second interrupt window, Socket.IO room hydration, `CombatController`, nearest-neighbor `DungeonCanvas`).

**Non-Goals:**
- Deep multi-page dialogue trees or persistent Town reputation economies.
- AI-generated arbitrary item stat math that could bypass combat balance.
- Spectator-only clients or open-world Town navigation.

## Decisions

### 1. Compact Campaign Story Ledger (`shared/src/types/schema.ts`)
- Add optional lore fields:
  - `CharacterDoc.loreTrait?: HeroTraitId` and `CharacterDoc.loreHook?: string` (max 120 chars).
  - `PartyDoc.partyBond?: PartyBondId` and `PartyDoc.partyHook?: string` (max 160 chars).
  - `PartyDoc.storyState?: CampaignStoryState` containing:
    - `nemesis: CampaignNemesis` (`id`, `name`, `title`, `motive`, `scheme`, `biomeId`, `tier`, `trailProgress`, `trailThreshold`, `defeatedCount`, `lastReaction`).
    - `activeClues: StoryClue[]` (capped to last 8; `id`, `text`, `targetQuestId?`, `advancesNemesis?`, `source`).
    - `decisions: DilemmaRecord[]` (capped to last 6; `roomName`, `prompt`, `chosenLabel`, `consequence`).
    - `chronicle: ChronicleEntry[]` (capped to last 20; `id`, `timestamp`, `kind`, `title`, `summary`).
    - `unlockedRelics: string[]` (IDs/titles of unique relics awarded).
    - `specialQuests: QuestOffer[]` (persisted NPC-unlocked quests carrying `uniqueReward` and `isNemesisShowdown`).
- **Rationale**: Capping arrays and storing short structured records guarantees prompts stay under ~250 tokens while remaining rich across multi-dungeon campaigns.
- **Alternative Considered**: Passing raw `logEntries` / full `campaignLog` → rejected because it overflows local `num_ctx: 2048` and gets diluted by combat spam.

### 2. Curated Unique Relic Templates + AI Flavor (`shared/src/data/lore.ts`)
- Define curated catalogs for `HERO_TRAITS`, `PARTY_BONDS`, `NEMESIS_TEMPLATES`, and `UNIQUE_RELIC_TEMPLATES` (covering tiers 1–4 weapons/armor/trinkets with a balanced slight edge above standard tier gear).
- When a Town NPC unlocks a special quest (or a Nemesis Showdown spawns), the server pairs a balanced `relicTemplateId` with a flavor `name` and `lore` string serialized directly on `QuestOffer.uniqueReward`.
- Store dynamic unique relic descriptors on `PartyDoc` (or resolve `equip:unique:<templateId>:<slug>` using template stats + saved custom label/lore) so clients and server share identical stat calculations without mutating the static `EQUIPMENT_DEFS` map.
- **Rationale**: Gives exciting named quest loot without risking broken/unbalanced AI-invented stats.

### 3. AI Provider Prompt & Schema Extensions (`server/src/ai/`)
- Add `buildCompactStorySummary(storyState, dungeonGraph)` in `dmPrompts.ts` emitting a tight ~150–250 token JSON/text digest.
- **Origin Story & Nemesis**:
  - Extend `OriginStoryInput` with hero traits/hooks and party bond/hook.
  - Only call `generateOriginStory` when `!party.originStory`; seed `party.storyState.nemesis` once via deterministic-backed helper (with AI flavor when available).
- **Dungeon Blueprint**:
  - Extend `DungeonBlueprintInput` with `storySummary`, `selectedQuestHook`, `activeClues`, and `isNemesisShowdown`.
  - Extend `DungeonBlueprintSchema` / `BLUEPRINT_JSON_SCHEMA` so `roomType === 'story'` rooms may include an optional `dilemma` (`prompt`, `choices[2..3]` with `id`, `label`, `summary`, `effectTag`: `'boon' | 'gold' | 'clue' | 'nemesis_anger' | 'heal' | 'risk_trap'`).
  - Always fill missing dilemmas on `story` rooms with curated deterministic fallback dilemmas so Story Rooms are consistently interactive.
- **Exploration Turns**:
  - Extend `ExplorationPromptInput` with `storySummary` (`dungeonTitle`, `questObjective`, `dungeonLore`, `nemesisSummary`, `discoveredClues`, `recentChoices`).
- **Town NPC Dialogue**:
  - Add `resolveTownNpc(input: TownNpcPromptInput): Promise<TownNpcResponse>` across `AiDmProvider`, `GeminiAiDmProvider`, `LocalLlmProvider`, `CompositeAiDmProvider`, and `MockAiDmProvider`.
  - Strict Zod schema: `{ reply, outcome: 'none' | 'clue' | 'quest' | 'brawl', clueText?, targetQuestId?, advancesNemesis?, questTitle?, questHook?, biomeId?, relicTemplateId?, relicName?, brawlReason? }`.
  - Server enforces guardrails: if `town.brawlUsed === true`, downgrade `'brawl'` to `'clue'` or tense `'none'`; limit each NPC to `2` exchanges per Town visit.

### 4. Multiplayer Flows: Dilemma Voting, Town NPCs, and Tavern Brawl
- **Story Room Moral Dilemma Voting (`ExplorationController`)**:
  - Examining a Story Room opens `room.activeDilemma` (synced on `RoomSnapshot`) with a 15-second vote timer (`explore:dilemma_vote`).
  - Resolves early once every connected living hero votes. Majority wins; ties break to the initiating hero's vote (or first-voted tied option).
  - Applies the choice's mechanical effect (`effectTag`), appends to `storyState.decisions` and `storyState.chronicle`, updates `storyState.nemesis.trailProgress` if clue-bearing, speaks the outcome asynchronously, and marks `storyDiscovered = true`.
- **Town NPC `1 Lead + 1 React` (`TownController`)**:
  - Each Town visit spawns 2–3 `TownNpc` records seeded from `shopSeed` + Chronicle context (e.g., tavern keeper, hooded informant, mercenary captain).
  - Socket events: `town:npc_talk_start`, `town:npc_talk_submit`, `town:npc_react_start`, `town:npc_react_submit`, `town:npc_close` (plus voice audio transcription via the existing STT provider).
  - Attitude chips (*Ask Rumors*, *Press Hard*, *Bribe*, *Provoke*, *Share a Drink*) act as instant one-tap inputs alongside voice/text.
  - Other Town tabs (Inn/Market) stay usable concurrently during NPC chat; only a triggered Tavern Brawl transitions the entire party into combat.
- **Non-Lethal Tavern / Alleyway Brawl (`shared/src/engine/dungeon.ts` + `CombatController`)**:
  - `createTavernBrawlRoom(tier, partySize, rng, reason)` builds a compact `14x10` `tavern_brawl` arena with wooden table/barrel obstacles and 2–4 tier-scaled enemies (brawlers, cutthroats, or Nemesis spies).
  - `ActiveRoom.isTownBrawl = true` tells `CombatController` (and `RoomManager` victory/wipe handler):
    - On victory: award bonus gold + forced clue/quest contract, set `town.brawlUsed = true`, clear `combat` and `isTownBrawl`, and restore `status = 'town'`.
    - On defeat: skip campaign wipe, set living/downed heroes to `1 HP`, set `town.brawlUsed = true`, clear `combat` and `isTownBrawl`, log the tavern ejection, and restore `status = 'town'`.

### 5. UI & Visual Layer (`web/src/`)
- **`CharacterCreator.tsx` / `HostSetup.tsx`**: Compact pill chips for Hero Trait / Party Bond + single optional short input (`maxLength={120}` / `160`).
- **`TownHub.tsx`**: Add `Tavern` tab (NPC cards, attitude chips, voice/text input, `+1 React` banner) and `Chronicle` drawer toggle; render special unique-relic quest badges and gold-framed Nemesis Showdown offer on `Quests`.
- **`ExplorationController.tsx`**: Show the active Story Dilemma voting cards with live vote counts and countdown when `snapshot.activeDilemma` is present, plus a Chronicle button.
- **`TvView.tsx` & `DungeonCanvas.tsx` / `pixelSprites.ts`**: Compact Nemesis Trail & objective bar; shared Story Dilemma vote overlay; shared Town NPC dialogue card; `tavern_brawl` warm timber/lantern pixel palette with tables & barrels under `imageSmoothingEnabled = false`.

## Risks / Trade-offs

- **Local LLM latency / schema slips on NPC replies** → Mitigate with strict 250-token prompt budget, Zod sanitization, 1 JSON retry, Gemini failover, and deterministic outcome fallbacks per attitude chip.
- **Town brawl interrupting a teammate browsing the Market** → Mitigate by announcing a brief toast/banner before combat locks in and preserving personal gold/inventory committed before the brawl.
- **Legacy saved parties missing `storyState` or `loreTrait`** → Mitigate via a `ensureStoryState(party, tier)` helper that lazily initializes default Nemesis/Chronicle structures on load/start without breaking migrations.
- **Dilemma vote stalling if a player goes AFK** → Mitigate with the 15-second auto-resolve timer and tie-break rule.
