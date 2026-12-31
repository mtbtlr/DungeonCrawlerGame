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

---

## Gameplay, Rune System & Maze Dungeon Ideas

- **Class Balance (Melee vs. Ranged/Mages)**: Rebalance classes so melee heroes keep pace with ranged fighters and mages, who currently clear rooms much faster.
- **Clearer Skill & Magic Bonus Tooltips**: Display exact mechanical bonuses (damage/heal dice, hit/defense modifiers, duration, range, and AoE) clearly on every Rune and skill in the UI.
- **Discovery-Driven Rune System**: Make magic and skills a function of Runes discovered throughout dungeons (looted from chests, shrines, bosses, and secret rooms, then attuned/slotted by heroes) alongside Rune crafting/modifiers.
- **Branching Maze Dungeons & Upper-Right Minimap**: Replace linear room chains with AI-generated branching maze boards paired with a fog-of-war minimap in the upper right showing visited rooms; vary room types across monster encounters, treasure vaults, trap chambers, and story/lore rooms that deepen the dungeon narrative.
- **Party Origin Story & Shared Lore**: Let players enter a campaign with a generated or collaborative opening story establishing the party's lore and why the heroes gathered together.
- **Mechanical Exploration Outcomes (Temp Buffs, Permanent Gear Enchantments & Curses)**: Make narrative skill-check outcomes (such as drawing power from an arcane monument) apply real gameplay effects instead of flavor text alone—supporting temporary combat/stat buffs, permanent weapon or armor enchantments/modifications, and risk/reward curses on weapons or armor when risky interactions fail or backfire.
- **High-Def TV Graphics Uplevel**: Upgrade dungeon tiles, hero/monster sprites, props, and visual effects to higher-detail art and sharper rendering so the main board looks crisp rather than overly blocky on high-definition TVs.
- **Ongoing Story Progression**: Ensure the campaign and dungeon narrative actively unfolds and evolves room-by-room and across dungeons—tracking discoveries, party choices, and escalating plot beats so each crawl feels like a progressing story rather than disconnected encounters.
- **Varied Room Sizes & Room Modifiers**: Make dungeon rooms feel genuinely distinct by varying room dimensions/shapes (tight corridors, wide halls, multi-pillar chambers) and introducing room variables/modifiers (e.g., lighting/visibility, terrain hazards, cover layouts, elemental or environmental effects, and varied encounter compositions).

---

## Local LLM on a Dedicated AI Node (Qwen3.5)

- **Dedicated Local AI Provider**: Add an optional local LLM provider (e.g., Qwen3.5 via Ollama or an OpenAI-compatible server) running on a dedicated AI node as an alternative or fallback to cloud Gemini calls.

### 1. Model Sizing (Qwen3.5, Apache 2.0)

- **`qwen3.5:9b` (6.6–7.6 GB) — Best Sweet Spot for Most Dedicated GPUs**: Fits comfortably on a 12–16 GB GPU with room left over for parallel KV caches; noticeably better than 4B at staying in character, tracking dungeon state, and following strict JSON schemas.
- **`qwen3.5:4b` (3.3–4.0 GB) — Best for High Throughput / Tight Hardware**: Ideal for modest 8–12 GB GPUs and concurrent requests needing sub-second responses for snappy NPC barks or short room descriptions.
- **`qwen3.5:27b` (17–20 GB) — Best Quality on a 24+ GB GPU**: Strong fit for an RTX 3090/4090 or L4-class card when leaning heavily on rich, dynamic storytelling and complex multi-turn NPC memory rather than pure speed.
- All three sizes are **Apache 2.0** licensed for commercial use without surprises.

### 2. Ollama Concurrency & Scaling

- **Default gotcha**: Out of the box, Ollama sets `OLLAMA_NUM_PARALLEL=1`, processing one request at a time per model and queuing the rest (up to `OLLAMA_MAX_QUEUE=512`), causing latency to stack up in multiplayer games.
- **Recommended environment config** (systemd override or Docker):

  ```ini
  OLLAMA_NUM_PARALLEL=4        # Start at 2–4 and load-test your VRAM
  OLLAMA_MAX_LOADED_MODELS=1   # Prevent accidental model swapping
  OLLAMA_KEEP_ALIVE=-1         # Keep Qwen3.5 pinned in VRAM permanently
  ```

- **KV cache math**: Each parallel slot multiplies KV cache memory. Even though Qwen3.5 supports a 256K context window, explicitly pass `options: { "num_ctx": 2048 }` (or `4096`) in API payloads so 4 parallel slots do not exhaust VRAM.
- **When to outgrow Ollama**: At dozens of simultaneous active generations, migrate the AI node to **vLLM** or **`llama-server`** with continuous batching—keeping the same OpenAI-compatible HTTP contract while dramatically improving tail latency under load.

### 3. Node Topology & API Best Practices

- **Network isolation**: Keep port `11434` on a private LAN/VLAN only—never expose Ollama to the public internet. Route all calls through the game server (not the web client directly) to sanitize player input, enforce per-player rate limits, and inject authoritative game state into the system prompt.
- **Disable thinking tokens**: Pass `think: false` in `/api/chat` requests so Qwen3.5 reasoning/thinking mode does not add latency or burn tokens during real-time dungeon interactions.
- **Async / non-blocking calls**: Never block game ticks or transitions waiting on an LLM. Treat AI node calls as async jobs with a strict `3–5s` timeout and fall back to pre-authored lines if the queue backs up.
- **Structured outputs**: Use Ollama's `format` JSON schema parameter so the game server receives deterministic fields (e.g., `dialogue`, `emotion`, `action_tag`) alongside generated text.
