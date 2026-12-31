# Spec Delta

## MODIFIED Requirements

### Requirement: Quest Board and next delve launch
The system SHALL present two to three tier-appropriate quests on the Quest Board—each carrying a structured `BiomeId` (`sunken_crypt`, `lava_vault`, `frozen_sanctum`, `mossy_ruins`, or `astral_spire`)—alongside NPC-unlocked special quests with unique loot previews, attached clues, and the Nemesis Showdown quest once tracked down, launching the party into the selected biome once all players mark Ready.

#### Scenario: Host launches the next dungeon from Town
- **WHEN** all joined players in Town mark themselves Ready and the Host selects a quest on the Quest Board and taps Embark
- **THEN** the system locks the party roster, generates the new dungeon scaled to the party's tier and chosen duration, and transitions `/tv` and `/play` into the new delve's loading and opening narration sequence

#### Scenario: Selected quest biome styles the launched dungeon
- **WHEN** the Host selects a quest with `biomeId` set to `frozen_sanctum` and embarks
- **THEN** the generated dungeon stores `biome: 'frozen_sanctum'` and `/tv` and `/play` render its ice-crypt palette and drifting snow particles

#### Scenario: NPC-unlocked special quest appears with unique loot and clue
- **WHEN** a Town NPC unlocks a special quest or reveals a clue targeting a quest
- **THEN** the Quest Board displays that special quest with its named unique relic preview and attached clue badge

#### Scenario: Nemesis Showdown quest unlocks once Nemesis trail is complete
- **WHEN** the party's Nemesis trail meter reaches its threshold
- **THEN** the Quest Board displays a highlighted Nemesis Showdown quest allowing the party to confront the active Campaign Nemesis

## ADDED Requirements

### Requirement: Town NPC discussions with lead-and-react outcomes
The system SHALL populate each Town visit with two to three NPCs reactive to the party's Chronicle, allow players to converse using voice, text, or attitude chips with the unified 3-second `1 Lead + 1 React` window, and resolve structured outcomes (special quest, clue, or brawl) with deterministic fallbacks.

#### Scenario: Player talks to a Town NPC with teammate +1 React
- **WHEN** Player A initiates a discussion with a Town NPC and Player B taps `React` within 3 seconds
- **THEN** the server locks out additional reactors and resolves both players' statements together in a single AI-voiced NPC reply on `/tv`

#### Scenario: Town NPC discussion unlocks a special unique-loot quest
- **WHEN** an NPC exchange resolves with a `quest` outcome
- **THEN** the server adds a special quest tied to a named unique relic onto the Town Quest Board and logs the discovery in the party's Chronicle

#### Scenario: Town NPC discussion reveals a quest or Nemesis clue
- **WHEN** an NPC exchange resolves with a `clue` outcome
- **THEN** the server attaches the clue to a relevant Quest Board offer or advances the Campaign Nemesis trail in the Story Ledger

### Requirement: Non-lethal Tavern and Alleyway brawls
The system SHALL allow a provoked Town NPC discussion to trigger at most one fast, non-lethal Tavern or Alleyway brawl per Town visit on a compact grid arena, returning the party straight back to Town afterward regardless of outcome.

#### Scenario: Provoked Town NPC triggers a Tavern Brawl and returns to Town on victory
- **WHEN** an NPC discussion resolves with a `brawl` outcome and the party defeats the tavern enemies
- **THEN** the server awards bonus gold plus a forced clue or quest contract and returns `/tv` and `/play` directly to the Town Hub

#### Scenario: Losing a Tavern Brawl returns heroes to Town at 1 HP without campaign wipe
- **WHEN** every hero is Downed during a Tavern Brawl
- **THEN** the server ends the brawl without triggering a campaign wipe, restores heroes to 1 HP, and returns the party to the Town Hub where they can recover at the Inn

#### Scenario: Town Brawl limited to once per Town visit
- **WHEN** the party has already fought a Tavern Brawl during the current Town visit and another NPC exchange would trigger a brawl
- **THEN** the server suppresses the second brawl and downgrades the outcome to a tense clue or dismissal without starting combat
