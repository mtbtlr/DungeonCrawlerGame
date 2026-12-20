# town-hub Specification

## Purpose

Provides a shared between-dungeon Town Square on `/tv` and concurrent phone controls on `/play` where victorious parties recover at the Inn, buy and sell class- and tier-matched gear simultaneously at the Market, and choose their next delve from the Quest Board.

## Requirements

### Requirement: Town Hub unlocked between dungeon delves
The system SHALL start newly created parties in the Town Hub (`town` session phase) with random starting gold (25–55g) so heroes can buy supplies before embarking on Dungeon 1, and SHALL return victorious parties to the Town Hub after conquering a dungeon to prepare for their next delve.

#### Scenario: New party starts in Town Hub with random gold
- **WHEN** all players in the lobby create their heroes, mark Ready, and the Host starts the adventure
- **THEN** each hero receives a random starting gold pouch between 25g and 55g, `/tv` displays the shared pixel Town Square, and every player's phone opens the personal Town tabs (`Inn`, `Market`, `Quest Board`) to prepare before embarking on Dungeon 1

#### Scenario: Victorious party enters Town Hub
- **WHEN** a party defeats a dungeon boss and the Host chooses Visit Town Hub
- **THEN** the system persists the dungeon victory into the party's campaign log, transitions `/tv` to the shared pixel Town Square, and displays personal Town tabs (`Inn`, `Market`, `Quest Board`) on every player's phone

### Requirement: Town Inn full recovery
The system SHALL provide a Town Inn action that restores every hero to 100% Max HP and Max MP, clears any Downed state, and resets dungeon-scoped passives with zero ambush risk.

#### Scenario: Party rests at the Town Inn
- **WHEN** a player triggers Rest at the Inn while the session is in `town`
- **THEN** the system restores every hero in the party to full HP and MP, clears Downed status, resets dungeon-scoped once-per-run passives (such as Half-Orc Relentless), logs the recovery on `/tv`, and triggers no ambush roll

### Requirement: Simultaneous Rune and Gear Market
The system SHALL let every player independently browse a personal, class- and party-tier-matched Market catalog on their phone, buy items with personal gold, and sell unequipped inventory items concurrently without turn locks.

#### Scenario: Two players purchase gear at the same time
- **WHEN** Player A and Player B simultaneously buy different items from their personal Market tabs with sufficient gold
- **THEN** the server validates and commits each player's gold deduction and inventory update atomically without blocking or affecting the other player's purchase

#### Scenario: Player lacks sufficient gold
- **WHEN** a player attempts to buy an item whose price exceeds their current gold
- **THEN** the server rejects the purchase and preserves the player's gold and inventory unchanged

#### Scenario: Player sells an unequipped bag item
- **WHEN** a player sells an unequipped equipment item or consumable from their bag in the Market
- **THEN** the server removes one unit from the player's inventory and awards its sell value in personal gold

### Requirement: Quest Board and next delve launch
The system SHALL present two to three tier-appropriate quests on the Quest Board—each carrying a structured `BiomeId` (`sunken_crypt`, `lava_vault`, `frozen_sanctum`, `mossy_ruins`, or `astral_spire`)—allow the Host to pick a quest along with duration and difficulty, and launch the leveled party into the next dungeon styled with the selected quest's biome once all joined players mark Ready.

#### Scenario: Host launches the next dungeon from Town
- **WHEN** all joined players in Town mark themselves Ready and the Host selects a quest on the Quest Board and taps Embark
- **THEN** the system locks the party roster, generates the new dungeon scaled to the party's tier and chosen duration, and transitions `/tv` and `/play` into the new delve's loading and opening narration sequence

#### Scenario: Selected quest biome styles the launched dungeon
- **WHEN** the Host selects a quest with `biomeId` set to `frozen_sanctum` and embarks
- **THEN** the generated dungeon stores `biome: 'frozen_sanctum'` and `/tv` and `/play` render its ice-crypt palette and drifting snow particles
