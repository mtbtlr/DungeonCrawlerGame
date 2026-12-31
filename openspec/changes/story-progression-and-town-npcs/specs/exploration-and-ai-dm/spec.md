# Spec Delta

## MODIFIED Requirements

### Requirement: AI-narrated Origin Story straight into dungeon
The system SHALL weave each hero's quick-pick lore trait and optional one-liner together with the Host's party bond into a permanent Origin Story generated once per party, seed an initial Campaign Nemesis, speak the story aloud on `/tv`, and preserve it without overwriting on subsequent dungeons.

#### Scenario: New party begins session
- **WHEN** the Host starts a session for a newly formed party
- **THEN** `/tv` displays and reads aloud a concise AI-generated Origin Story referencing the party's heroes and immediately loads Room 1 on the pixel map

#### Scenario: Permanent origin preserved on subsequent dungeons
- **WHEN** an established party embarks on a second or later dungeon from Town Hub
- **THEN** the system preserves the party's existing permanent Origin Story and active Campaign Nemesis instead of overwriting them

## ADDED Requirements

### Requirement: Compact Campaign Story Ledger injected into AI DM context
The system SHALL inject a compact structured story summary (bounded within roughly 150–250 tokens) into dungeon blueprint generation, exploration turns, boss introductions, resume recaps, and Town NPC dialogues so both local and cloud AI models maintain narrative continuity.

#### Scenario: Dungeon blueprint incorporates campaign arc and active clues
- **WHEN** the server generates a blueprint for the next dungeon
- **THEN** the prompt includes the permanent origin summary, active Campaign Nemesis, selected quest hook, active clues, and recent dilemma outcomes

#### Scenario: Exploration actions receive dungeon lore and discovered clues
- **WHEN** a player performs an exploration action inside a room
- **THEN** the AI DM prompt includes the dungeon's lore, quest objective, Nemesis summary, discovered story clues, and recent moral choices

### Requirement: Story Room moral dilemmas with party voting
The system SHALL present an AI-authored (or deterministic fallback) moral dilemma with two to three meaningful choices when a party examines a Story Room, resolve it via a quick party vote across all phones, apply immediate consequences, and record the decision in the Campaign Story Ledger.

#### Scenario: Party votes on a Story Room moral dilemma
- **WHEN** a Story Room is examined and players cast votes for dilemma choices on `/play`
- **THEN** the server resolves the majority choice once all connected heroes vote or the vote timer expires, applies the choice's effect, logs the outcome on `/tv`, and records it for later rooms and boss encounters

#### Scenario: Dilemma tie breaks to initiating hero and records consequence
- **WHEN** the dilemma vote ends in a tie between two choices
- **THEN** the server breaks the tie in favor of the choice backed by the initiating hero (or first-voted tied option) and records that outcome in the party's Chronicle

### Requirement: Recurring Campaign Nemesis escalation across dungeons
The system SHALL maintain an active Campaign Nemesis per arc whose lieutenants, clues, and reactions appear across dungeons, advance a Nemesis trail meter toward a Showdown quest, and seed a fresh higher-tier Nemesis upon defeat.

#### Scenario: Early dungeon clues advance the Nemesis trail
- **WHEN** the party discovers a Nemesis clue in a Story Room, defeats a Nemesis lieutenant dungeon, or earns a trail clue from a Town NPC
- **THEN** the server increments the Nemesis trail progress and persists the clue in the Campaign Story Ledger

#### Scenario: Defeating a Nemesis concludes the arc and seeds a new villain
- **WHEN** the party clears the unlocked Nemesis Showdown quest
- **THEN** the server records the victory in the Chronicle, awards a trophy relic, and generates a new Campaign Nemesis scaled for the next tier
