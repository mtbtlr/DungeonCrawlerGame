# Design

## Context

See `proposal.md` — Why for motivation. The archived Milestone 1 MVP (`core-dungeon-mvp`) already laid forward-compatible foundations across the monorepo:
- `CharacterDoc` (`shared/src/types/schema.ts`) already models `level` (`1..20`), `xp`, `perks: string[]`, `signatureRank` (`0..4`), nullable `equipment` (`weapon`, `armor`, `trinket`), `inventory`, `gold`, `partyId`, and `relentlessUsedInDungeon`.
- `PartyDoc` already contains `campaignLog: string[]` and `townState: { unlocked: boolean; shopSeed?: string }`.
- `SessionDurationMinutes` already declares `30 | 60 | 120 | 240 | 0` (`0` = Multiday), though `MvpDurationSchema` and `HostSetup.tsx` currently restrict setup to `30 | 60`.
- `DataStore` (`server/src/persistence/store.ts`) and `FirestoreStore` (`server/src/persistence/firestoreStore.ts`) persist `users`, `characters`, `parties`, and `gameSessions`, but lack listing queries by owner/member/host and full mid-session pause snapshots (`heroPositions`, `combat`, `originStory`, `recapText`).
- `RoomManager` (`server/src/game/roomManager.ts`) manages active rooms in memory with `'victory'`, `'wipe'`, `'paused'`, and `'ended'` in `SessionStatus`, but currently has no `'town'` phase or `TownController`.

## Goals / Non-Goals

**Goals:**
- Scale content, loot, monsters, and Town Market stock seamlessly across four tier bands (`tier 1..4`) covering Levels 1–20.
- Support concurrent, lock-free Town Hub shopping alongside Inn full recovery and Quest Board embarkation in a dedicated server controller.
- Persist multi-dungeon parties and resumable pause snapshots cleanly in both `InMemoryStore` and `FirestoreStore` with zero breaking migrations.
- Match late-joining friends to the party's current level with queued multi-perk selection.

**Non-Goals:**
- Puzzle room mechanics or blank-rune crafting/slotting (separate future change).
- Multi-biome pixel tileset art, expanded sprite animation frames, ambient music loops, or Cloud Run autoscaling/Redis adapter (`pixel-polish-and-deploy`).
- Real-time trading between players (each player has a personal Market catalog and personal gold).

## Decisions

### 1. Four-Tier Banding (`tier = 1..4`) Driven by Party Average Level
- Define `getPartyTier(avgLevel: number): 1 | 2 | 3 | 4` in `shared/`: Lv 1–5 → Tier 1, Lv 6–10 → Tier 2, Lv 11–15 → Tier 3, Lv 16–20 → Tier 4.
- Add `MONSTER_DEFS` entries for Tiers 2–4 across all four archetypes (`armored`, `skirmisher`, `brute`, `caster`) plus Tier 2–4 bosses, alongside Tier 2–4 `EQUIPMENT_DEFS` and upgraded `CONSUMABLE_DEFS` (`greater_health_potion`, `greater_mana_vial`, `elixir_of_renewal`, `storm_flask`).
- Parameterize `generateDungeonGraph`, `rollClassMatchedEquipment`, and Town Market stock generation on `tier`.
- *Alternative considered*: Infinite arithmetic scaling on Tier 1 monster IDs. Rejected because named Tier 2–4 monsters, bosses, and items give tangible progression milestones across a 20-level campaign.

### 2. Full 20-Level Class Trees & Queued Perk Milestones
- Extend all 7 classes in `shared/src/data/classes.ts` with Tier 2–4 Runes (unlocking across Lv 6–19), Perk Choices at Lv 8, 12, and 16 (two balanced choices per milestone, tagged with `levelRequired`), Signature Upgrades II (Lv 10) and III (Lv 15), and a signature Level 20 Ultimate Rune.
- Replace the single boolean `pendingPerkCharacterIds: Set<string>` in `ActiveRoom` / `RoomSnapshot` with `pendingPerkLevels: Record<string, number[]>` (keeping `pendingPerkCharacterIds` derived for any existing client checks until updated).
- Whenever a hero crosses one or more perk levels (either post-fight or via friend drop-in), push each unanswered milestone (`4 | 8 | 12 | 16`) into `pendingPerkLevels[charId]`. `combat:select_perk` / `lobby:select_perk` validates the perk belongs to the hero's class and current milestone, pops that milestone, recomputes `computeEffectiveStats`, and persists.
- *Alternative considered*: Letting players pick any perk from any tier at once. Rejected to keep choices readable on phone screens and preserve milestone balance.

### 3. Dedicated `TownController` & Seeded Concurrent Market
- Add `'town'` to `SessionStatus`. New parties still enter Dungeon 1 directly after Origin Story; defeating a boss unlocks `party.townState.unlocked = true`, appends a summary entry to `party.campaignLog`, and offers `Visit Town Hub` on victory (`host:session_action` with `'visit_town'`).
- Create `server/src/game/townController.ts` managing:
  - **Inn (`town:inn_rest`)**: Restores every hero to 100% Max HP/MP, clears Downed, resets `relentlessUsedInDungeon = false`, zero ambush roll.
  - **Market (`town:buy_item` / `town:sell_item`)**: Seeded per player deterministically from `party.townState.shopSeed + character.classId + tier`, offering class-matched weapons/armor/trinkets (with `price` derived from rarity & tier) plus tier-appropriate consumables. Selling unequipped bag items refunds `Math.floor(price * 0.5)` gold. Each action mutates only the calling player's character document in-memory (single-threaded Node event loop guarantees atomic gold/inventory checks with zero cross-player contention), then persists and broadcasts.
  - **Quest Board (`town:select_quest` / `town:set_ready` / `town:embark`)**: Generates 3 quest offers (title, biome hook, tier, recommended duration, difficulty, boss teaser). Host picks a quest (and may adjust duration/difficulty); once all joined players mark Ready, Embark generates the next dungeon graph at `tier`, refreshes `shopSeed`, and enters the existing `'loading'` → `'origin'` → `'exploring'` flow.
- On `/tv`, add a compact pixel Town Square canvas scene (inn lantern, market stall, quest board, and party hero sprites standing in town).
- *Alternative considered*: Reusing the dungeon exploration canvas for Town. Rejected because a dedicated Town Square view immediately signals the safe intermission phase without combat controls cluttering `/play`.

### 4. Persistent Parties, Pause/Save Snapshots & AI Resume Recaps
- Extend `GameSessionDoc` in `server/src/persistence/store.ts` with optional snapshot fields: `heroPositions`, `combat`, `originStory`, `recapText`, `pausedFromStatus`, `selectedQuestId`, and `partyName`.
- Extend `DataStore` and `FirestoreStore` with:
  - `listPartiesByMemberUid(uid: string): Promise<PartyDoc[]>` (using `memberUids: string[]` on `PartyDoc` for fast Firestore `array-contains` lookup, alongside legacy `memberIds`).
  - `listPausedSessionsByHost(hostUid: string): Promise<GameSessionDoc[]>`.
  - `getCharactersByIds(ids: string[]): Promise<CharacterDoc[]>` (batched or sequential lookups).
- Add `AiDmProvider.generateRecap(input)` (plus deterministic fallback) generating a concise 3–4 sentence *"Previously on Rune Masters..."* summary from `party.campaignLog`, current room description, hero statuses, and recent log entries.
- Add socket events:
  - `host:list_saved` → returns saved parties and paused sessions owned/joined by the Host.
  - `host:pause_save` → captures `pausedFromStatus` (`'exploring' | 'combat' | 'town'`), persists full snapshot with `status = 'paused'`, clears active timers, and notifies room.
  - `host:resume_session` → hydrates the paused session (or loads a saved party straight into `'town'`), calls `generateRecap`, displays and speaks the recap on `/tv`, and restores active state as players reconnect.
- *Alternative considered*: Separate `campaigns` Firestore collection. Rejected because existing `parties` and `gameSessions` collections already hold `campaignLog`, `townState`, and session snapshots cleanly without extra joins.

### 5. Friend Drop-In Level Matching
- Add `createCharacterAtLevel(params)` in `shared/src/engine/stats.ts` that builds a starter hero at target `level` (`1..20`):
  - Sets `xp = LEVEL_XP_THRESHOLDS[level - 1]`.
  - Sets `signatureRank` (`0` Lv 1–4, `1` Lv 5–9, `2` Lv 10–14, `3` Lv 15–19, `4` Lv 20).
  - Equips the best class-eligible starter weapon and armor at `getPartyTier(level)` plus tier-appropriate starter consumables.
  - Returns `pendingPerkLevels = [4, 8, 12, 16].filter((lvl) => lvl <= level)`.
- When a new player saves a character in a lobby belonging to a leveled party (average level > 1), `RoomManager` uses `createCharacterAtLevel` with the party's rounded average level and blocks `lobby:set_ready` until all `pendingPerkLevels` for that character are selected.
- *Alternative considered*: Letting new players start at Lv 1 and catch up via boosted XP. Rejected per product goal: friends should immediately feel balanced and viable together on night one.

## Risks / Trade-offs

- **[Firestore query index requirements]** → `memberUids array-contains` + `status == 'paused'` lookups only need single-field indexes unless combined with `orderBy`; perform sorting by `updatedAt` in Node.js to avoid composite index deployment surprises.
- **[Large paused combat snapshot size]** → `CombatState` and `DungeonGraph` are well under Firestore's 1 MB document limit (typically < 30 KB); cap persisted `logEntries` at the latest 80 entries (already enforced in `persistRoom`).
- **[Mid-combat pause timer hygiene]** → Clear `voiceTimer` and `originTimer` on `host:pause_save` and guard async enemy turns so no timer mutates a paused session after saving.
- **[Gemini latency/outage on resume recap]** → Reuse the existing timeout + deterministic fallback pattern in `GeminiAiDmProvider.generateRecap` so resuming never hangs.
- **[Balance across Lv 6–20]** → Anchor Tier 2–4 monster HP, AC, Magic Defense, and attack/magic bonuses mathematically to expected hero stats at mid-tier (`avgLevel`), and validate via automated simulation tests across all 4 tiers.

## Migration Plan

- All new fields on `PartyDoc` (`memberUids`, `completedDungeons`, `tier`), `GameSessionDoc` (`pausedFromStatus`, `heroPositions`, `combat`, `originStory`, `recapText`, `selectedQuestId`), and `CharacterDoc` are strictly optional with safe defaults (`?? []`, `?? null`, `?? 1`).
- Existing Tier 1 (`core-dungeon-mvp`) documents load without migration scripts.
- `MvpDurationSchema` is widened to `SessionDurationSchema` (`30 | 60 | 120 | 240 | 0`), keeping `30` and `60` fully compatible.
