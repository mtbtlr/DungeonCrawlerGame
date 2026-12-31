# characters-and-progression Specification

## Purpose

Defines the seven balanced character classes, five races, unified 4-button action palette, universal healing access, Tier 1 (Levels 1–5) progression on a 20-level schema, personal inventories, equipment slots, and class-matched loot drops.

## Requirements

### Requirement: Seven playable classes with duplicates allowed
The system SHALL offer seven playable classes—Fighter, Berserker, Paladin, Rogue, Ranger, Wizard, and White Wizard—with distinct HP/MP/Move profiles, one unique signature ability each, and duplicate classes allowed, balanced so melee-only and caster parties clear dungeons at a comparable pace while keeping full-room ranged LOS and White Wizard mechanics intact.

#### Scenario: Party selects duplicate classes
- **WHEN** two players both choose Wizard or Fighter for the same dungeon run
- **THEN** the system allows both players to confirm their characters without restriction

#### Scenario: Wizard Blood Tap converts HP to MP
- **WHEN** a Wizard activates Blood Tap during combat planning
- **THEN** the system deducts a defined amount of the Wizard's HP and grants MP so the Wizard can afford abilities or spells when low on MP

#### Scenario: White Wizard Twin Blessing amplifies support
- **WHEN** a White Wizard uses Twin Blessing on a heal or party buff ability
- **THEN** the system applies that heal or buff to two allies (or a 3x3 target zone) while keeping the White Wizard strictly optional for party survival and mechanically unchanged by melee/ranged rebalancing

#### Scenario: Melee-only party engages quickly with gap-closers and higher weapon impact
- **WHEN** a Fighter, Berserker, Paladin, or Rogue enters a combat room
- **THEN** tightened enemy spawns, bumped base Move, a class gap-closer Rune, and stronger melee weapon/Rune dice let the melee hero engage and deal decisive damage by Turn 1 or Turn 2

#### Scenario: Ranger and Wizard retain full-room LOS with balanced basic attacks
- **WHEN** a Ranger or Wizard views targets with their starter weapon or ranged Runes across an open room
- **THEN** full-room line-of-sight targeting remains available while zero-MP basic bow/staff attacks use lighter damage dice than melee weapons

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

### Requirement: Full Levels 6–20 Rune, perk, and signature progression
The system SHALL unlock Tier 2–4 Runes across Levels 6–20 for all seven classes, grant Perk Choices at Levels 8, 12, and 16, apply Signature Upgrades II (Level 10) and III (Level 15), and unlock a Level 20 Ultimate Rune for each class.

#### Scenario: Hero crosses multiple perk milestones
- **WHEN** a character advances past one or more perk levels (4, 8, 12, or 16)
- **THEN** the system queues every pending perk level for that hero and presents choices sequentially on their phone until all pending perks are selected

#### Scenario: Signature upgrades and Level 20 Ultimate unlock
- **WHEN** a character reaches Level 10, Level 15, or Level 20
- **THEN** the system increments their signature rank (at Lv 10 and Lv 15) and unlocks their Level 20 Ultimate Rune in the combat `Runes` menu

### Requirement: Tier 2–4 equipment, consumables, and monster scaling
The system SHALL define Tier 2 (Lv 6–10), Tier 3 (Lv 11–15), and Tier 4 (Lv 16–20) weapons, armor (preserving AC vs. Magic Defense tradeoffs), trinkets, consumables, and monsters across all four archetypes, scaling loot drops and dungeon encounters to the party's tier.

#### Scenario: High-tier dungeon spawns matched monsters and loot
- **WHEN** a party enters a dungeon at average level 12 (Tier 3)
- **THEN** the system populates rooms with Tier 3 monsters and bosses, and awards Tier 3 class-matched equipment drops and upgraded consumables

### Requirement: Persistent multi-dungeon parties and campaign memory
The system SHALL persist each party's roster, character stats, equipment, personal inventories, gold, Town state, and dungeon victory `campaignLog` summaries across multiple sessions and dungeons.

#### Scenario: Party resumes across a new session
- **WHEN** a group completes a dungeon, ends the night, and loads the same saved party in a later session
- **THEN** every hero retains their exact level, XP, perks, signature rank, equipped gear, personal inventory, gold, and accumulated campaign log history

### Requirement: Structured Rune and skill bonus tooltips
The system SHALL display structured mechanical bonus chips on every Rune button across combat controls, exploration controls, and character inspection so players can see exact dice, damage/heal kind, range/area, buff/debuff modifiers, round durations, and HP/MP costs without guessing.

#### Scenario: Player views Runes in combat or exploration
- **WHEN** a player opens the `Runes` menu in combat, views Runes during exploration, or opens their character sheet modal
- **THEN** each Rune displays clear chips summarizing its MP cost, dice and damage/heal kind, range or area descriptor (such as `Melee 8-way`, `Dash 4 + Strike`, `Full-Room LOS`, `3x3 AoE`, or `Party`), and any exact stat modifier and duration

### Requirement: Unique geometric Rune sigil per skill
The system SHALL assign a distinct geometric vector Rune sigil and elemental accent color to every ability across all seven classes plus the universal `First Aid Rune`, with no duplicate glyph signatures shared by two different abilities.

#### Scenario: Phone displays unique Rune glyphs
- **WHEN** a player browses their unlocked Runes on `/play`
- **THEN** each Rune button renders that ability's own unique geometric vector glyph tinted with its elemental accent color
