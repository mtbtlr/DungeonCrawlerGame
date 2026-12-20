# Spec Delta

## ADDED Requirements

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
