# Spec Delta

## MODIFIED Requirements

### Requirement: Host TV claim and session configuration
The system SHALL assign the first authenticated user who scans or enters the unclaimed TV pairing code as the Host, allowing them to configure session parameters (`30m`, `1h`, `2h`, `4h`, or `Multiday` duration and Difficulty) or resume a saved party or paused session from their phone before opening the lobby to other players.

#### Scenario: Host configures a new game
- **WHEN** the Host claims an unpaired TV room and selects a session duration (`30m` or `1h`) and a Difficulty (`Story`, `Normal`, `Hard`, or `Nightmare`)
- **THEN** the system saves the session settings, transitions the TV to the party lobby displaying a Join QR code and room code, and awaits player joins

#### Scenario: Host selects an extended or Multiday duration
- **WHEN** the Host configures a new game or campaign with duration `2h`, `4h`, or `Multiday`
- **THEN** the system saves the selected session duration and transitions the TV to the party lobby ready for party creation and embarkation

#### Scenario: Host resumes a saved party or paused session
- **WHEN** the Host selects a previously saved party or paused session from their account on `/play`
- **THEN** the system loads the persisted party roster, levels, gear, gold, and saved snapshot into the room before inviting players to reconnect

#### Scenario: Unauthorized non-host attempts setup change
- **WHEN** a non-host player sends a session configuration change request
- **THEN** the system rejects the request and preserves the Host's settings

## ADDED Requirements

### Requirement: Friend drop-in at party level
The system SHALL automatically match a new player who joins an existing leveled party to the party's current level, equip tier-matched starter gear, and prompt the player to select all unlocked class Perks before readying up.

#### Scenario: New player joins a Level 9 party
- **WHEN** a friend joins a lobby belonging to a persistent party whose average level is 9 and creates a new character
- **THEN** the system initializes that hero at Level 9 with matching XP, Signature Upgrade rank, tier-matched starter weapon and armor, and prompts the player to choose their Level 4 and Level 8 class Perks before marking Ready
