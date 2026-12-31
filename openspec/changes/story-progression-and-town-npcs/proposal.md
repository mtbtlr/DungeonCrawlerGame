# Proposal

## Why

Today every dungeon blueprint starts from a blank slate (`party.campaignLog` is never passed to `generateDungeonBlueprint`), `resolveExploration` lacks `dungeonLore`, `questObjective`, and discovered clues, `generateOriginStory` overwrites `party.originStory` on every crawl, and the Town Hub has no living NPC interactions. To make Rune Masters feel like a continuous, evolving tabletop campaign without slowing down couch co-op or exceeding local `qwen3.5:9b` context budgets, we need compact persistent story memory, collaborative party origin lore, recurring villains, moral dilemmas, and interactive Town NPCs.

## What Changes

- **Collaborative Quick-Pick Origin Lore**: Add quick-pick Hero Trait chips with optional 1-line backstory hooks in `CharacterCreator`, plus Host Party Bond / Campaign Premise chips (or *AI Surprise Me*) with an optional 1-line hook in `HostSetup`. The AI weaves these once per party into a permanent `originStory` (never overwritten on subsequent dungeons) and seeds the party's initial Campaign Nemesis.
- **Compact Campaign Story Ledger**: Persist structured `storyState` on `PartyDoc` (active Nemesis, trail progress, active clues, moral dilemma decisions, Chronicle entries, and unlocked unique relics) and inject a compact summary (~150–250 tokens) into dungeon blueprints, exploration turns, boss intros, resume recaps, and Town NPC dialogues.
- **Recurring Campaign Nemesis Arc**: Early dungeons feature the Nemesis's lieutenants, cursed clues, and reactions to prior party choices, advancing a Nemesis trail meter. Once complete, a gold-framed **Nemesis Showdown** quest unlocks on the Town Quest Board; defeating the Nemesis concludes the arc with trophy loot and seeds a fresh higher-tier Nemesis.
- **Story Room Moral Dilemmas**: Examining a Story Room presents 2–3 meaningful choices resolved via a quick **Party Vote** across all phones (short timer, tie breaks to the initiating hero). Outcomes apply immediate tradeoffs, record durable Chronicle decisions, and ripple into later rooms and boss encounters.
- **Town Hub NPC Discussions (`Tavern / NPCs` tab)**: Populate each Town visit with 2–3 Town NPCs reacting to the Chronicle on a shared TV scene. Conversations use the familiar **`1 Lead + 1 React`** rhythm (voice, text, or attitude chips) and resolve to one of three impactful outcomes: unlocking a special quest with a named **Unique Relic** reward, revealing a clue tied to an active quest or the Nemesis, or triggering a non-lethal **Tavern / Alleyway Brawl** (max 1 per Town visit, returning straight to Town win or lose).
- **Chronicle Journal & TV Overlays**: Expose a Party Chronicle / Quest Journal drawer on `/play` and add TV HUD overlays for the active Nemesis/Objective, Story Dilemma votes, Town NPC dialogue cards, and a dedicated Tavern Brawl pixel arena palette.

## Out of Scope

- Multi-turn branching dialogue trees beyond 2 exchanges per NPC per Town visit.
- Permanent Town faction/reputation economy systems.
- Free-roaming open-world Town maps or spectator-only modes.

## Capabilities

### New Capabilities

None — all requirements extend existing capabilities cleanly.

### Modified Capabilities

- `exploration-and-ai-dm`: Permanent collaborative Origin Story generation, compact Campaign Story Ledger injection into AI DM prompts, Story Room moral dilemma party voting, and recurring Campaign Nemesis escalation across dungeons.
- `town-hub`: Quest Board support for NPC-unlocked unique-loot quests, quest clues, and the Nemesis Showdown quest; Town NPC `1 Lead + 1 React` discussions; and non-lethal Tavern/Alleyway brawls.
- `characters-and-progression`: Persistence of hero lore traits/one-liners, permanent party bond/origin, structured `storyState`, and unique relics; quick-pick hero trait selection with optional one-liners; and guaranteed named unique relic awards from special quests.
- `pixel-presentation`: TV overlays for active Nemesis trail, Story Dilemma voting, and Town NPC conversations; Phone Story Chronicle drawer; and nearest-neighbor Tavern/Alleyway pixel brawl arena.

## Impact

- **`shared/`**: Schema additions (`HeroTraitId`, `PartyBondId`, `CampaignNemesis`, `StoryClue`, `ActiveDilemma`, `CampaignStoryState`, `TownNpc`, `ActiveTownDialogue`, `UniqueRelicDef`), socket event payloads, curated lore trait/bond/unique-relic catalogs, and tavern brawl grid builder.
- **`server/`**: Shared AI prompts/JSON schemas (`dmPrompts.ts`), `resolveTownNpc` and Nemesis/dilemma extensions across Gemini, Local LLM, Composite, and Mock providers, plus `roomManager`, `explorationController`, `townController`, and `combatController` (`isTownBrawl` return path).
- **`web/`**: `CharacterCreator`, `HostSetup`, `TownHub` (`Tavern / NPCs` tab + Chronicle), `ExplorationController` (dilemma voting), `PlayView`, `TvView`, and `DungeonCanvas`/`pixelSprites` (Tavern Brawl arena tileset + overlays).
- **Backward Compatibility**: All new `PartyDoc` and `CharacterDoc` fields are optional with lazy hydration defaults for existing in-memory/Firestore saves.
