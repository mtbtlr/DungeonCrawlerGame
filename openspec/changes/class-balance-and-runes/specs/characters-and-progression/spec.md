# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
