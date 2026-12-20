# auth-and-pairing Specification

## Purpose

Enables players to sign in with full accounts or join quickly as guests, and pairs a shared Smart TV display with personal mobile controllers using a zero-typing QR code and room code flow.

## Requirements

### Requirement: Multi-provider authentication and guest join
The system SHALL allow players to authenticate using Google Sign-In, Email/Password, or Quick Guest Join without requiring account creation before entering a game lobby.

#### Scenario: Sign in with Google or Email/Password
- **WHEN** a user selects Google Sign-In or submits valid Email/Password credentials on `/play`
- **THEN** the system authenticates the user, loads or initializes their account profile, and allows them to claim a TV or join a room

#### Scenario: Quick Guest Join with later upgrade
- **WHEN** a player chooses Quick Guest Join after scanning a game QR code
- **THEN** the system creates a temporary authenticated guest session linked to their character and allows them to upgrade that guest session to a Google or Email/Password account later without losing their character data

### Requirement: Zero-typing Smart TV pairing screen
The system MUST allow a Smart TV or desktop browser at `/tv` to open directly to a pairing screen displaying a scannable QR code, a 6-letter room code, and a one-click audio unlock control without requiring text entry or login on the TV.

#### Scenario: Initial TV display
- **WHEN** a browser navigates to `/tv` with no active session
- **THEN** the system generates a unique 6-letter room code, renders a QR code linking to `/play?room=<code>`, and shows a single button to unlock browser audio playback for spoken narration

#### Scenario: Remote audio unlock
- **WHEN** a user activates the audio unlock button on the TV screen
- **THEN** the TV marks its audio context unlocked and displays readiness for spoken AI Dungeon Master narration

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

### Requirement: Lobby QR join and ready synchronization
The system SHALL display every joined player's character card on `/tv` in real time and allow the Host to start the dungeon once all joined players mark themselves ready.

#### Scenario: Friend scans QR code to join lobby
- **WHEN** a player scans the lobby QR code or enters the 6-letter room code, finishes creating their character, and taps Ready
- **THEN** the system updates the player's ready state across the TV lobby and all connected phones immediately

#### Scenario: Host starts session
- **WHEN** at least one player is joined, all joined players are marked Ready, and the Host taps Start Game
- **THEN** the system locks lobby membership and transitions the TV and phones into the new party's Origin Story sequence

### Requirement: Friend drop-in at party level
The system SHALL automatically match a new player who joins an existing leveled party to the party's current level, equip tier-matched starter gear, and prompt the player to select all unlocked class Perks before readying up.

#### Scenario: New player joins a Level 9 party
- **WHEN** a friend joins a lobby belonging to a persistent party whose average level is 9 and creates a new character
- **THEN** the system initializes that hero at Level 9 with matching XP, Signature Upgrade rank, tier-matched starter weapon and armor, and prompts the player to choose their Level 4 and Level 8 class Perks before marking Ready
