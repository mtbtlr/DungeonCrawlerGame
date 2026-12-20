# Spec Delta

## MODIFIED Requirements

### Requirement: Quest Board and next delve launch
The system SHALL present two to three tier-appropriate quests on the Quest Board—each carrying a structured `BiomeId` (`sunken_crypt`, `lava_vault`, `frozen_sanctum`, `mossy_ruins`, or `astral_spire`)—allow the Host to pick a quest along with duration and difficulty, and launch the leveled party into the next dungeon styled with the selected quest's biome once all joined players mark Ready.

#### Scenario: Host launches the next dungeon from Town
- **WHEN** all joined players in Town mark themselves Ready and the Host selects a quest on the Quest Board and taps Embark
- **THEN** the system locks the party roster, generates the new dungeon scaled to the party's tier and chosen duration, and transitions `/tv` and `/play` into the new delve's loading and opening narration sequence

#### Scenario: Selected quest biome styles the launched dungeon
- **WHEN** the Host selects a quest with `biomeId` set to `frozen_sanctum` and embarks
- **THEN** the generated dungeon stores `biome: 'frozen_sanctum'` and `/tv` and `/play` render its ice-crypt palette and drifting snow particles
