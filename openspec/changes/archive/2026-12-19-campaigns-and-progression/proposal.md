# Proposal

## Why

The archived Milestone 1 MVP (`core-dungeon-mvp`) delivers complete single-session delves across Levels 1–5, but friend groups currently have no way to carry their leveled party across multiple dungeons, spend gold in a Town Hub, pause and resume long or multiday sessions, progress through Levels 6–20, or bring late-joining friends up to party level. This change turns Rune Masters into a full multi-session campaign RPG while building directly on the forward-compatible schemas established in `core-dungeon-mvp`.

## What Changes

- **Levels 6–20 Progression & Tier 2–4 Content**:
  - Expand all 7 playable classes (*Fighter, Berserker, Paladin, Rogue, Ranger, Wizard, White Wizard*) with Tier 2–4 Runes across Levels 6–20, Perk Choices #2 (Lv 8), #3 (Lv 12), and #4 (Lv 16), Signature Upgrades II (Lv 10) & III (Lv 15), and Level 20 Ultimate Runes.
  - Add Tier 2–4 weapons, armor (preserving Physical AC vs. Magic Defense tradeoffs), trinkets, and consumables.
  - Add Tier 2–4 monsters and bosses across all four archetypes (*Armored, Skirmisher, Brute, Caster*) scaled by party tier.
- **Town Hub (Between-Dungeon Intermission)**:
  - Introduce a `'town'` session phase unlocked after clearing a dungeon (new parties still go straight from Origin Story into Dungeon 1).
  - Render a shared pixel Town Square on `/tv` and personal phone tabs on `/play` for:
    - **Inn**: Full 100% HP/MP recovery, Downed revival, and reset of dungeon-scoped passives (such as Half-Orc *Relentless*) with zero ambush risk.
    - **Rune & Gear Market**: Simultaneous personal shopping where each player browses class- and tier-matched gear/consumables, buys with personal gold, and sells unequipped bag items concurrently without turn locks.
    - **Quest Board**: Displays 2–3 tier-appropriate dungeon quests with Host-configurable session length and difficulty to launch the leveled party into their next delve.
- **Persistent Multi-Dungeon Parties & Campaign Memory**:
  - Persist party rosters, levels, XP, perks, equipment, inventories, gold, and `campaignLog` summaries across sessions and completed dungeons so Host setup can either create a new party or resume a saved campaign.
- **Extended Session Lengths, Pause/Save & AI Recaps**:
  - Expand Host session setup from `30m`/`1h` to also support `2h` (8–10 rooms), `4h` (12–15 rooms), and `Multiday` (unbounded, pause-anytime, no forced 80% boss cutoff).
  - Allow the Host to pause and save full session state mid-dungeon or in Town, and resume later from the TV/Host flow with an AI-generated *"Previously on Rune Masters..."* recap narrated aloud on `/tv`.
- **Friend Drop-In at Party Level**:
  - Automatically initialize new players joining an existing leveled party at the party's current level with tier-matched starter equipment and a queued multi-perk selector in the lobby for all passed perk milestones (Lv 4, 8, 12, 16).

### Out of Scope (Deferred to Future Changes)

- **Exploration Expansion (Puzzle Rooms & Rune Crafting)**: Pressure plates, rune-sequence doors, AI-voiced riddle statues, lever-bridged chasms, trap gauntlets, secret wall alcoves, and blank Rune stone crafting/slotting.
- **`pixel-polish-and-deploy` (Change 3)**: Multi-biome pixel tilesets, expanded sprite animations, boss music/ambient audio loops, spectator couch reactions, and production Cloud Run hardening.

## Capabilities

### New Capabilities
- `town-hub`: Shared between-dungeon Town Square on `/tv` and concurrent phone controls for the Inn (100% recovery), personal simultaneous Rune & Gear Market (buy/sell), and Quest Board launching the next leveled delve.

### Modified Capabilities
- `auth-and-pairing`: Expand Host session configuration to support `2h`, `4h`, and `Multiday` durations plus resuming saved parties/campaigns, and add friend drop-in auto-matching the party's current level.
- `characters-and-progression`: Extend progression from Tier 1 (Lv 1–5) to full Levels 6–20 (Runes, Perks #2–#4, Signature Upgrades II–III, Lv 20 Ultimates), add Tier 2–4 gear/consumables/monsters, and persist multi-dungeon party rosters and campaign memory.
- `exploration-and-ai-dm`: Expand duration-paced dungeon sizing for `2h`, `4h`, and unbounded `Multiday` runs, and add pause/save snapshots with AI-voiced *"Previously on Rune Masters..."* recaps on resume.

## Impact

- **Shared (`shared/`)**: Extended `CLASS_DEFS` (Lv 6–20 Runes/Perks/Ultimates), Tier 2–4 items/consumables/monsters, Town/Shop/Quest/Campaign types, party-tier helpers, `createCharacterAtLevel`, and updated dungeon graph sizing.
- **Server (`server/`)**: Extended `DataStore` and `FirestoreStore` with party/paused-session listing and snapshot persistence, new `TownController`, `host:pause_save` / `host:resume_session` handlers, `AiDmProvider.generateRecap`, and drop-in level matching inside `RoomManager`.
- **Web (`web/`)**: Pixel Town Square view on `/tv`, Town Hub tabs (`Inn`, `Market`, `Quest Board`) on `/play`, updated `HostSetup` (extended durations + saved campaigns), queued multi-perk selector modal, and pause/resume controls.
- **No breaking changes**: Existing Level 1–5 `core-dungeon-mvp` characters and sessions remain valid with optional/defaulted campaign fields.
