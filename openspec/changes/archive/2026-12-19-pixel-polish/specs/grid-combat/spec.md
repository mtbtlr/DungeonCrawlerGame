# Spec Delta

## MODIFIED Requirements

### Requirement: Synthesized combat sound effects and animations
The system SHALL play Web Audio sound effects on `/tv` matching combat action events (`attack`, `defend`, `hit`, `miss`, `crit`, `heal`, `buff`, `move`) alongside expanded cues (level-up fanfare, boss sting), independent `TTS`/`SFX`/`Music` toggles, sprite breathing/walk/attack animations, distinct projectiles/AoE rings/heal beams, death dissolve particles, crit/boss screen shake, and `CRITICAL HIT!` / `NATURAL 1!` callout banners.

#### Scenario: Hero lands a critical hit or defends
- **WHEN** a hero scores a critical hit or confirms `Defend`
- **THEN** `/tv` plays the matching attack/crit chime or metallic shield clang (when audio is unlocked and unmuted) and renders the corresponding animation and floating popup

#### Scenario: Distinct spell and fumble visual feedback
- **WHEN** a combatant casts an offensive Rune, defeats an enemy, or rolls a Natural 1 fumble
- **THEN** `/tv` renders the matching spell projectile/AoE effect, enemy death dissolve particles, or a brief `NATURAL 1!` callout banner respecting the independent `SFX` toggle
