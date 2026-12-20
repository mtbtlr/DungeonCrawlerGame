# Spec Delta

## MODIFIED Requirements

### Requirement: Multi-frame sprite animations and combat VFX
The system SHALL animate heroes and monsters with multi-frame idle breathing and walk cycles, render distinct weapon and Rune visual effects (arrows, fire/ice/arcane bolts, melee cleave arcs, AoE burst rings, and healing light beams), flash a glowing Rune sigil overlay displaying the exact unique Rune glyph and Rune title whenever any Rune is cast (in combat or exploration), play enemy death dissolve particles on defeat, and apply subtle screen shake on critical hits and boss hits.

#### Scenario: Ranged or magic Rune versus melee cleave
- **WHEN** a hero casts a fire/ice/arcane Rune, fires an arrow, or strikes with a melee weapon
- **THEN** `/tv` renders the corresponding bolt, arrow projectile, or melee cleave arc rather than a single generic colored dot

#### Scenario: Glowing Rune Flash on combat Rune activation
- **WHEN** a hero casts any Rune during combat (offensive, healing, buff, gap-closer, or Blood Tap)
- **THEN** `/tv` flashes an expanding, pulsing Rune sigil overlay (~800ms) centered on the arena or caster showing that specific skill's unique geometric glyph and title before fading cleanly

#### Scenario: Glowing Rune Flash on out-of-combat Rune activation
- **WHEN** a hero casts a healing Rune during dungeon exploration
- **THEN** `/tv` receives the Rune Flash event and renders the matching unique Rune sigil overlay and title on the exploration canvas

#### Scenario: Absorbed armor damage feedback in combat
- **WHEN** a Glancing Hit or Solid Hit has damage absorbed by target `AC` or `Magic Defense`
- **THEN** the `/tv` combat log and action feedback clearly display both the final damage dealt and the amount absorbed by armor or Magic Defense

#### Scenario: Enemy defeat dissolve
- **WHEN** an attack or Rune reduces an enemy to 0 HP
- **THEN** `/tv` plays pixel dissolve particles at the defeated enemy's tile before clearing the sprite from the arena
