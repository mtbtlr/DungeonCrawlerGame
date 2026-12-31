# pixel-presentation Specification

## Purpose

Defines the visual, animation, audio, and couch-reaction presentation layer for Rune Masters across `/tv` and `/play`, including multi-biome pixel tilesets, the animated Town Square canvas, combat VFX, synthesized SFX with auto-ducking music loops, and joined-player reactions.

## Requirements

### Requirement: Five playable dungeon biomes with ambient particles
The system SHALL support five distinct dungeon biomes—`sunken_crypt`, `lava_vault`, `frozen_sanctum`, `mossy_ruins`, and `astral_spire`—rendering matching pixel floor, wall, door, and prop palettes alongside drifting ambient canvas particles (dust, embers, snow, spores, or starlight) while preserving nearest-neighbor scaling.

#### Scenario: Biome-matched dungeon rendering
- **WHEN** the party enters a dungeon whose biome is `lava_vault`
- **THEN** `/tv` and `/play` render volcanic basalt floor/wall/door palettes and drifting ember particles on the canvas with crisp nearest-neighbor pixel scaling

#### Scenario: Default fallback biome
- **WHEN** an older or saved dungeon snapshot omits an explicit biome field
- **THEN** the renderer defaults safely to `sunken_crypt` without error

### Requirement: Animated pixel Town Square canvas on TV
The system SHALL render an animated 2D pixel Town Square canvas at the top of the `/tv` Town Hub above compact quest cards, depicting the cobblestone plaza, the Crimson Hearth Inn with flickering lantern and chimney smoke, a glowing Market stall, a wooden Quest Board, idle-breathing party hero sprites, and live `READY`, `IN TOWN`, or `OFFLINE` badges.

#### Scenario: Party enters Town Hub
- **WHEN** the session transitions to `town`
- **THEN** `/tv` renders the animated pixel Town Square canvas populated with every joined hero's sprite and status badge alongside compact quest offer cards

#### Scenario: Live ready-badge updates in Town
- **WHEN** a player marks Ready on `/play` or disconnects while in Town
- **THEN** the Town Square canvas updates that hero's badge to `READY` or `OFFLINE` in real time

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

### Requirement: Expanded Web Audio SFX and auto-ducking ambient music
The system SHALL play synthesized Web Audio SFX for level-up fanfare, skill-check dice clatter, Market coins, chests, doors, and boss entrance stings, plus low-volume retro synth ambient loops for `town`, `explore`, and `boss` that smoothly duck while AI DM TTS speaks. `/tv` SHALL expose independent `TTS`, `SFX`, and `Music` mute toggles.

#### Scenario: Independent TV audio toggles
- **WHEN** the user mutes `Music` while leaving `SFX` and `TTS` enabled on `/tv`
- **THEN** background synth loops fall silent while combat/UI SFX and AI DM narration continue playing normally

#### Scenario: Music auto-ducks during AI DM narration
- **WHEN** AI DM TTS playback starts while ambient music is playing
- **THEN** the music gain smoothly ducks down until narration finishes, then restores to its normal low ambient level

#### Scenario: Exploration and economy SFX cues
- **WHEN** a skill check rolls, a player buys/sells at the Market, a chest opens, a door transitions, or the party levels up
- **THEN** `/tv` plays the matching synthesized sound cue when audio is unlocked and `SFX` is unmuted

### Requirement: Joined-player couch reactions and dramatic roll callouts
The system SHALL provide a compact quick-reaction tray on `/play` for joined players to emit emoji reactions (`⚔️`, `🔥`, `🎉`, `😱`, `💀`, `🛡️`) with a server-enforced ~1.5s cooldown that float hero-labeled bubbles onto `/tv`, without adding spectator-only joins. `/tv` SHALL also display brief animated `CRITICAL HIT!` and `NATURAL 1!` callout banners.

#### Scenario: Joined player sends a couch reaction
- **WHEN** a joined player taps a reaction button on `/play` outside the cooldown window
- **THEN** the server broadcasts the reaction to `/tv`, which displays a floating animated bubble tagged with the sender's hero name

#### Scenario: Reaction rate-limited by cooldown
- **WHEN** a player sends a second reaction within 1.5 seconds of their previous reaction
- **THEN** the server rejects the duplicate reaction cleanly without spamming `/tv`

#### Scenario: Critical hit and Natural 1 callout banners
- **WHEN** a combat roll produces a Natural 20 critical hit or a Natural 1 fumble
- **THEN** `/tv` displays a brief animated `CRITICAL HIT!` or `NATURAL 1!` callout banner synchronized with the action animation and SFX
