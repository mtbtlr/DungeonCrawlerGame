# Spec Delta

## Purpose

Defines the seven balanced character classes, five races, unified 4-button action palette, universal healing access, Tier 1 (Levels 1–5) progression on a 20-level schema, personal inventories, equipment slots, and class-matched loot drops.

## ADDED Requirements

### Requirement: Seven playable classes with duplicates allowed
The system SHALL offer seven playable classes—Fighter, Berserker, Paladin, Rogue, Ranger, Wizard, and White Wizard—each with distinct HP/MP/Move profiles and one unique signature ability, and SHALL allow multiple players in the same party to select the same class.

#### Scenario: Party selects duplicate classes
- **WHEN** two players both choose Wizard for the same dungeon run
- **THEN** the system allows both players to confirm their characters without restriction

#### Scenario: Wizard Blood Tap converts HP to MP
- **WHEN** a Wizard activates Blood Tap during combat planning
- **THEN** the system deducts a defined amount of the Wizard's HP and grants MP so the Wizard can afford abilities or spells when low on MP

#### Scenario: White Wizard Twin Blessing amplifies support
- **WHEN** a White Wizard uses Twin Blessing on a heal or party buff ability
- **THEN** the system applies that heal or buff to two allies (or a 3x3 target zone) while keeping the White Wizard strictly optional for party survival

### Requirement: Five races with positive-only passives
The system SHALL provide five playable races—Human, Elf, Dwarf, Halfling, and Half-Orc—each granting a positive stat bonus and signature passive without punishing stat penalties against any class.

#### Scenario: Halfling Lucky rerolls Natural 1
- **WHEN** a Halfling rolls a Natural 1 on an attack or spell roll for the first time in a combat encounter
- **THEN** the system automatically rerolls the d20 once and uses the new result

#### Scenario: Half-Orc Relentless prevents first KO
- **WHEN** a Half-Orc drops to 0 HP for the first time in a dungeon run
- **THEN** the system leaves the Half-Orc standing at 1 HP instead of marking them Downed

### Requirement: Unified four-button action palette and universal First Aid
The system SHALL present every character with four primary combat action buttons—`Attack`, `Defend`, `Abilities`, and `Item`—combining skills and spells under `Abilities` and guaranteeing every character knows `First Aid` (1 MP) regardless of class.

#### Scenario: Non-caster accesses Abilities menu
- **WHEN** a Fighter or Berserker opens `Abilities` on their phone
- **THEN** the system lists their non-magical class skills alongside `First Aid` (1 MP) in one unified menu

#### Scenario: Any class uses First Aid
- **WHEN** any character with at least 1 MP selects `First Aid` targeting themselves or an adjacent ally
- **THEN** the system spends 1 MP and restores HP (or revives a Downed adjacent ally)

### Requirement: Tier 1 progression on a 20-level schema
The system SHALL model character progression across Levels 1–20 in its data schema and execute Tier 1 (Levels 1–5) unlocks in gameplay, including new abilities, Level 4 Perk Choice #1, and Level 5 Signature Upgrade I.

#### Scenario: Shared party XP triggers immediate post-fight level-up
- **WHEN** a combat encounter ends and the equal shared party XP pushes the party across a level threshold
- **THEN** the system immediately raises every hero's level, increases their Max HP/MP, grants a celebratory recovery boost of ~25% of Max HP/MP, and displays a level-up modal on each player's phone

#### Scenario: Player selects Level 4 perk
- **WHEN** a character reaches Level 4 after a fight
- **THEN** the system prompts that player to choose one of two class Perk options before returning to exploration

### Requirement: Personal inventories and three equipment slots
The system SHALL give each character a personal consumable inventory and three equipment slots: Weapon, Armor (trading off Physical AC vs. Magic Defense), and Trinket.

#### Scenario: Equipping armor updates combat defenses
- **WHEN** a player equips Heavy Plate instead of Arcane Robes in their Armor slot
- **THEN** the system increases their Physical AC and adjusts their Magic Defense accordingly, updating effective combat stats immediately

#### Scenario: Personal item consumption
- **WHEN** a player uses a Healing Potion or Mana Vial from their `Item` menu
- **THEN** the system decrements only that player's personal inventory count and does not draw from teammates' bags

### Requirement: Class-matched personal loot drops
The system SHALL award personal, class-matched equipment and consumable drops to each player individually from chests, encounters, and bosses to prevent loot contention.

#### Scenario: Encounter victory distributes personal drops
- **WHEN** a party defeats a combat encounter or opens a treasure chest
- **THEN** the system generates eligible class-matched gear or consumables directly into each player's personal inventory and shows each player their drop on `/play`
