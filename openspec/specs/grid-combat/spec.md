# grid-combat Specification

## Purpose

Defines the deterministic, turn-based initiative grid combat loop displayed as a 2D pixel dungeon arena with a right-hand combat log on the TV, a zoomed tappable mini-grid on each player's phone, and synthesized combat sound effects.

## Requirements

### Requirement: Pixel grid arena and synchronized phone mini-grid
The system SHALL render each combat encounter on an `18x12` to `22x14` tile grid with walls/pillars for cover and line-of-sight alongside a right-hand combat and story log on `/tv`, paired with a zoomed tappable mini-grid on each player's `/play` phone screen.

#### Scenario: Entering combat renders arena and log
- **WHEN** an encounter begins in the current dungeon room
- **THEN** `/tv` renders all heroes, enemies, obstacles, initiative order, HP/MP bars, and a live combat log sidebar while each phone renders a centered interactive mini-grid highlighting valid move and target tiles on that hero's turn

### Requirement: Turn-based initiative order with zero auto-defend timeout
The system SHALL roll Initiative (`d20 + Move`) for every hero and enemy at combat start, enforce strict turn order where only the active unit may act, wait without auto-defaulting to `Defend` during a hero's turn, and reset each player's phone action selection to unselected at the start of every turn.

#### Scenario: Out-of-turn player attempts action
- **WHEN** Player B sends a move or attack request while Player A holds the active initiative turn
- **THEN** the server rejects Player B's request and preserves the turn order

#### Scenario: Hero moves then acts within one turn
- **WHEN** the active hero taps a reachable blue tile to move and then selects `Attack`, `Defend`, a Rune, or an `Item`
- **THEN** the hero moves first, recalculates valid targets from the new tile, executes the chosen action, and advances initiative to the next living unit

#### Scenario: Active hero Blood Tap Rune is a free swift action
- **WHEN** a Wizard activates Blood Tap Rune on their turn
- **THEN** HP converts to MP immediately without ending the Wizard's turn so they can cast another Rune right away

### Requirement: Active enemy chase and attack AI
The system SHALL execute each enemy's turn dynamically against live hero positions—moving toward the nearest living (or taunting) hero and attacking if within range—so players cannot avoid enemy hits simply by moving before attacks resolve.

#### Scenario: Enemy chases and attacks hero on enemy turn
- **WHEN** initiative advances to a living enemy outside melee range of the nearest hero
- **THEN** the enemy moves toward that hero's current tile and immediately attacks if now within attack range

### Requirement: Synthesized combat sound effects and animations
The system SHALL play Web Audio sound effects on `/tv` matching combat action events (`attack`, `defend`, `hit`, `miss`, `crit`, `heal`, `buff`, `move`) alongside expanded cues (level-up fanfare, boss sting), independent `TTS`/`SFX`/`Music` toggles, sprite breathing/walk/attack animations, distinct projectiles/AoE rings/heal beams, death dissolve particles, crit/boss screen shake, and `CRITICAL HIT!` / `NATURAL 1!` callout banners.

#### Scenario: Hero lands a critical hit or defends
- **WHEN** a hero scores a critical hit or confirms `Defend`
- **THEN** `/tv` plays the matching attack/crit chime or metallic shield clang (when audio is unlocked and unmuted) and renders the corresponding animation and floating popup

#### Scenario: Distinct spell and fumble visual feedback
- **WHEN** a combatant casts an offensive Rune, defeats an enemy, or rolls a Natural 1 fumble
- **THEN** `/tv` renders the matching spell projectile/AoE effect, enemy death dissolve particles, or a brief `NATURAL 1!` callout banner respecting the independent `SFX` toggle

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

### Requirement: Defend stance persists for a full round and restores MP
The system SHALL activate `Defend` only when explicitly confirmed by the active player, keep its AC/Magic Defense bonus and damage reduction active until the start of that hero's next turn, and restore a small amount of MP (with Dwarf Iron Resolve granting +1 extra MP).

#### Scenario: Hero explicitly confirms Defend
- **WHEN** the active hero selects `Defend` and confirms it
- **THEN** the hero gains +4 AC, +2 Magic Defense, damage reduction until their next turn, and MP recovery

### Requirement: Downed state, revival, and party wipe
The system SHALL place a hero who reaches 0 HP into a `Downed` state on their tile rather than applying permadeath, allow allies to revive them via `First Aid Rune`, Revival Tonic, or White Wizard ranged revive, and fail the dungeon only when all heroes are simultaneously `Downed`.

#### Scenario: Ally revives a Downed teammate
- **WHEN** a living hero moves adjacent to a `Downed` ally and uses `First Aid Rune` (or a White Wizard revives from range)
- **THEN** the revived hero leaves the `Downed` state with restored HP and rejoins the initiative order on their next turn

#### Scenario: Full party wipe
- **WHEN** every hero in the party is simultaneously `Downed`
- **THEN** the system ends the combat encounter in defeat and displays the dungeon failure summary on `/tv` and `/play`

### Requirement: No automatic healing between encounters
The system SHALL NOT automatically restore HP or MP when a combat encounter ends, requiring players to cast recovery Runes, use items, `Defend`, earn celebratory level-up boosts, or take a risky Dungeon Rest to recover.

#### Scenario: Encounter victory preserves attrition
- **WHEN** a party defeats all enemies without triggering a level-up
- **THEN** every hero retains their exact remaining HP and MP entering exploration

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
