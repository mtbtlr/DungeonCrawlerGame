# Spec Delta

## ADDED Requirements

### Requirement: Campaign story HUD, dilemma voting, and Town NPC overlays
The system SHALL display the active Campaign Nemesis trail and quest objective on `/tv`, render shared Story Room dilemma and Town NPC dialogue cards on `/tv` synchronized with phone controls, and expose a Party Chronicle journal drawer on `/play`.

#### Scenario: TV displays active Nemesis trail and Story Chronicle access on phones
- **WHEN** a party has an active Campaign Nemesis during exploration or in Town
- **THEN** `/tv` displays a compact Nemesis trail indicator and `/play` lets players open the Party Chronicle drawer to inspect origin lore, clues, and past decisions

#### Scenario: Story Room dilemma displays shared TV scene and phone vote options
- **WHEN** a Story Room moral dilemma opens for voting
- **THEN** `/tv` renders the dilemma prompt and live vote counts while each phone displays the two to three selectable choice cards

#### Scenario: Town NPC conversation renders shared dialogue card on TV
- **WHEN** a player talks to a Town NPC during the `town` phase
- **THEN** `/tv` displays the NPC's name, role, and spoken response alongside the active `1 Lead + 1 React` countdown

### Requirement: Tavern and Alleyway pixel brawl arena
The system SHALL render non-lethal Tavern and Alleyway brawls using a dedicated warm timber-and-lantern pixel palette with tables and barrels as cover obstacles under crisp nearest-neighbor canvas scaling.

#### Scenario: Town Brawl renders tavern floor, tables, and barrels with nearest-neighbor scaling
- **WHEN** a Town NPC exchange triggers a Tavern Brawl
- **THEN** `/tv` and `/play` render the compact tavern pixel grid with wooden floor tiles, tables, barrels, lanterns, and nearest-neighbor scaling
