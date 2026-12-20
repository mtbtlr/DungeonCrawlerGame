# RuneForged — Future Feature Ideas

This file captures gameplay, visual, and platform ideas queued beyond the Milestone 1 MVP (`core-dungeon-mvp`).

---

## Puzzle Rooms (Exploration Expansion)

- **Pressure Plates**: Rooms with floor switches requiring two or more heroes to split up and stand on specific tiles simultaneously to unlock a sealed vault or drop a barrier.
- **Rune-Sequence Doors**: Glowing carved glyphs on the dungeon walls where heroes decipher the correct activation order using Arcana/Perception checks or clues discovered earlier on the floor.
- **Riddle Statues & Guardians**: AI-voiced ancient statues that pose short riddles; answering cleverly grants blessings or bonus Rune shards, while failing awakens stone golems.
- **Lever-Bridged Chasms**: Collapsing walkways and pit hazards toggled by wall levers, rewarding scouting and teamwork before pushing deeper.
- **Timed Trap Gauntlets**: Spike/arrow corridors with clear visual telegraphs where heroes coordinate movement or use Shield/Shadow Runes to cross unscathed.
- **Secret Wall Alcoves**: Hidden cracks spotted via Perception that reveal rare Rune tablets, gold stashes, or shortcuts around elite packs.

---

## Change 2 Roadmap: `campaigns-and-progression`

- **Levels 6–20 Rune Discovery**: Expand all 7 classes with Tier 2–4 Runes, Perk Choices (#2, #3, #4), Signature Rune upgrades (Ranks II–III + Apex), and Lv 20 Ultimate Runes.
- **Rune Crafting & Slotting**: Discover blank Rune stones in chests and forge custom modifiers (e.g., *Echoing*, *Vampiric*, *Piercing*, *Wide*) onto favorite class Runes.
- **Town Hub**: Pixel town square unlocked between dungeons featuring:
  - **Inn**: Full 100% HP/MP restore.
  - **Rune & Gear Market**: Simultaneous phone shopping for weapons, armor, trinkets, and consumables.
  - **Quest Board**: Pick the next dungeon biome, session length, and difficulty.
- **Persistent Multi-Dungeon Parties**: Carry party level, gold, gear, and campaign memory across multiple sessions and dungeons.
- **Extended Session Lengths**: Support `2h`, `4h`, and `Multiday` campaigns with pause/save snapshots and AI-voiced *"Previously on RuneForged..."* recaps on resume.
- **Friend Drop-In at Party Level**: New players joining an existing high-level party auto-match the party's level with a fast Rune & Perk selector in the lobby.

---

## Change 3 Roadmap: `pixel-polish-and-deploy`

- **Audio & SFX**: Retro synthesized sword clangs, spell whooshes, dice-roll clatter, level-up fanfares, ambient dungeon torches/wind, and custom boss music loops.
- **Multi-Biome Tilesets**: Distinct pixel palettes and props for *Sunken Crypt*, *Lava Vault*, *Frozen Sanctum*, *Mossy Ruins*, and *Astral Spire*.
- **Expanded Sprite Animations**: Multi-frame idle breathing, walk cycles, distinct spell projectile sprites, and death dissolve effects.
- **Spectator / Couch Reactions**: Quick emoji/cheer reactions from phones popping onto the TV combat log during crits and Natural 1 fumbles.
- **Production Cloud Run Hardening**: Multi-instance scaling (Redis adapter if needed), structured logging, rate limiting, and CDN caching for static assets.
