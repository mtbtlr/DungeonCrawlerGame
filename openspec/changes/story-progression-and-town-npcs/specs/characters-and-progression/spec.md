# Spec Delta

## MODIFIED Requirements

### Requirement: Persistent multi-dungeon parties and campaign memory
The system SHALL persist each party's roster, character stats, equipment, personal inventories, gold, Town state, hero lore traits/one-liners, permanent party bond and origin story, structured `storyState` (active Nemesis, clues, dilemma decisions, Chronicle entries), unlocked unique relics, and `campaignLog` summaries across multiple sessions and dungeons.

#### Scenario: Party resumes across a new session
- **WHEN** a group completes a dungeon, ends the night, and loads the same saved party in a later session
- **THEN** every hero retains their exact level, XP, perks, signature rank, equipped gear, personal inventory, gold, and accumulated campaign log history

#### Scenario: Structured story ledger persists across sessions and dungeons
- **WHEN** a party records a moral dilemma decision, earns a Nemesis clue, or unlocks a special quest and resumes in a later session
- **THEN** the reloaded party retains its Nemesis trail, active clues, Chronicle entries, and permanent origin story identically

## ADDED Requirements

### Requirement: Quick-pick hero traits and optional backstory one-liners
The system SHALL let players choose a quick-pick Hero Trait chip and an optional one-sentence backstory hook during character creation, and let the Host select a quick-pick Party Bond chip (or AI Surprise Me) with an optional hook, without blocking zero-typing starts.

#### Scenario: Hero selects a quick-pick trait and optional one-liner
- **WHEN** a player chooses a trait chip such as `Oathbound` and enters an optional short backstory line before saving their hero
- **THEN** the server persists those lore fields on the character and weaves them into the party's permanent Origin Story

#### Scenario: Zero-typing default hero creation remains supported
- **WHEN** players skip typing optional backstory lines and leave default quick-pick selections
- **THEN** character creation and lobby start complete smoothly without requiring extra text input

### Requirement: Unique quest reward relics
The system SHALL guarantee that clearing an NPC-unlocked special quest (or Nemesis Showdown) awards its advertised named unique relic (built on a balanced tier-scaled equipment template with custom flavor) directly to the party alongside standard boss drops.

#### Scenario: Clearing an NPC-unlocked special quest awards its named unique relic
- **WHEN** the party defeats the boss of a special quest advertising a named unique relic reward
- **THEN** the server grants that named unique relic with its advertised stats and lore into inventory and records the trophy in the party's Chronicle
