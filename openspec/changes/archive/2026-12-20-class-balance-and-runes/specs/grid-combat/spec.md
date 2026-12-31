# Spec Delta

## MODIFIED Requirements

### Requirement: Deterministic d20 hit/miss resolution against AC and Magic Defense
The system SHALL resolve physical attacks using `d20` impact rolls with `Attack Bonus` against target `AC`, and offensive magic using `d20` impact rolls with `Magic Bonus` against target `Magic Defense`, so misses are rare while armor, monster archetypes (Armored, Skirmisher, Brute, Caster), active buffs/debuffs, and close-quarters engagement meaningfully shape damage.

#### Scenario: Rare miss on Natural 1
- **WHEN** an attack or offensive Rune rolls a Natural 1 on the d20 (after any Halfling Lucky reroll)
- **THEN** the system resolves the attack as a miss dealing 0 damage and logs the fumble on `/tv`

#### Scenario: Glancing hit on low rolls
- **WHEN** an attack or offensive Rune rolls 2 through 4 on the d20
- **THEN** the system lands a Glancing Hit dealing 75% base damage before armor or Magic Defense mitigation

#### Scenario: Solid hit with armor absorption and overflow penetration
- **WHEN** an attack or offensive Rune rolls 5 through 19 on the d20
- **THEN** the system lands a Solid Hit dealing 100% base damage adjusted by target `AC` (physical) or `Magic Defense` (magic)—absorbing 4% damage per point the defense exceeds `attackerBonus + 6` (capped at 45%, minimum 1 damage) or adding `+1` bonus damage per 2 points the attacker bonus exceeds `targetDefense - 6`—and logs any absorbed damage on `/tv`

#### Scenario: Offensive magic targets Armored monster
- **WHEN** a Wizard casts an offensive Rune against an Armored monster with higher Physical AC than Magic Defense
- **THEN** the system resolves the impact roll and damage mitigation using `Magic Bonus` against the monster's `Magic Defense` rather than its Physical `AC` and logs the roll and any absorbed damage on `/tv`

#### Scenario: Natural 20 critical hit
- **WHEN** an attack or Rune roll shows a Natural 20 on the d20
- **THEN** the system treats the attack as an automatic hit with doubled damage dice, bypasses all armor/Magic Defense absorption, and logs a critical hit highlight on `/tv`

#### Scenario: Close-quarters penalty on ranged attacks
- **WHEN** a combatant uses a ranged weapon or offensive Rune (`range > 1`) while a living enemy stands within 8-way adjacent range (Chebyshev distance `<= 1`)
- **THEN** the system applies a `-2` penalty to the attacker's effective Attack/Magic bonus for that shot's mitigation calculation and reports the penalty in the roll result

## ADDED Requirements

### Requirement: Eight-way diagonal attack and ability reach
The system SHALL compute combat attack range, Rune targeting range, adjacent-enemy AoE, close-quarters checks, and enemy AI attack range using Chebyshev distance (`max(|dx|, |dy|)`) while keeping grid walking movement strictly 4-way cardinal.

#### Scenario: Diagonal melee strike hits adjacent enemy
- **WHEN** a hero with a `range: 1` melee weapon or Rune targets an enemy standing diagonally adjacent (`|dx| = 1, |dy| = 1`)
- **THEN** the system treats the enemy as in range and resolves the attack normally

#### Scenario: Walking path remains four-way cardinal
- **WHEN** the active hero views reachable blue movement tiles on their turn
- **THEN** movement reachability and pathfinding use 4-way orthogonal steps around obstacles rather than diagonal corner cutting

### Requirement: Melee gap-closer dash-and-strike Runes
The system SHALL allow Runes configured with a `dashRange` to target a living enemy within `dashRange + 1` (Chebyshev distance), automatically dashing the hero to the nearest open tile 8-way adjacent to the target along a clear path and immediately executing the strike in the same action.

#### Scenario: Hero dashes and strikes with a gap-closer Rune
- **WHEN** a Fighter, Berserker, Paladin, or Rogue casts their gap-closer Rune on a living enemy reachable within `dashRange + 1` tiles
- **THEN** the hero moves onto the nearest open 8-way adjacent tile along a valid path, immediately resolves the Rune strike against that enemy, emits move and Rune VFX events, and consumes their turn action

#### Scenario: Gap-closer blocked by obstacles or full encirclement
- **WHEN** no open 8-way adjacent tile around the target is reachable within `dashRange` along an unobstructed path
- **THEN** the server rejects the gap-closer cast with a clear error message and leaves the hero's position, MP, and action unused
