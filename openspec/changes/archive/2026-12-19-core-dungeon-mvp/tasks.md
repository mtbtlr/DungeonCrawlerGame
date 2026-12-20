# Tasks

## 1. Monorepo & GCP Foundation

- [x] 1.1 Initialize npm workspaces (`shared/`, `server/`, `web/`) with strict shared TypeScript config, Vitest, and lint scripts, and verify `npm install` and `npm run build` succeed cleanly.
- [x] 1.2 Scaffold the Fastify + Socket.IO server (`server/`) serving health checks and built `web/` static assets on a single origin, with a Cloud Run `Dockerfile` configured for port binding; verify the server starts and `GET /health` returns 200.
- [x] 1.3 Wire Firebase Admin SDK and Firestore repositories for the forward-compatible collections (`users`, `characters`, `parties`, `gameSessions`) plus Firebase Auth token verification middleware, verified against the local Firebase Emulator Suite with repository unit tests.
- [x] 1.4 Implement the `AiDmProvider` interface and Google Gemini API adapter covering Zod-validated structured JSON DM responses (with 1 retry + deterministic fallback), speech-to-text (STT), and text-to-speech (TTS), plus a deterministic mock provider for tests; verify unit tests cover valid JSON, malformed JSON retry/fallback, and timeout fallback.
- [x] 1.5 Document local dev setup (Firebase Emulators, `GEMINI_API_KEY`, mock AI flag) and Cloud Run deployment flags (`--timeout=3600`, `--session-affinity`, `--max-instances=1`) in `README.md` and verify every documented command is accurate.

## 2. Shared Game Rules & Data Tables

- [x] 2.1 Define shared Socket.IO event contracts, room/session state types, and forward-compatible Level 1–20 character/party/session schemas in `shared/`, and verify `npm run typecheck` passes across all workspaces.
- [x] 2.2 Implement the 7 classes (`Fighter`, `Berserker`, `Paladin`, `Rogue`, `Ranger`, `Wizard` with *Blood Tap*, `White Wizard` with *Twin Blessing* & ranged revive) and 5 races (`Human`, `Elf`, `Dwarf`, `Halfling` Lucky, `Half-Orc` Relentless) with universal 1-MP `First Aid`, Tier 1 (Lv 1–5) unlocks, Lv 4 Perk Choice #1, and Lv 5 Signature Upgrade I; verify unit tests validate all class/race stats, duplicates, and Lv 1–5 unlock tables.
- [x] 2.3 Implement equipment tables (Weapon, Armor AC vs. Magic Defense tradeoff, Trinket), consumable items, class-matched personal drop tables, 4 monster archetypes (*Armored, Skirmisher, Brute, Caster*), and Difficulty modifiers (`Story`, `Normal`, `Hard`, `Nightmare` including Dungeon Rest ambush chances); verify unit tests confirm stat calculations and drop filtering match class eligibility.
- [x] 2.4 Implement the deterministic combat & skill-check engine (`d20 + Atk vs AC`, `d20 + Mag vs Magic Defense`, Nat 20 double-dice crit, Nat 1 fumble, Halfling Lucky reroll, Half-Orc Relentless, `Defend` +AC/+MP regen with Dwarf bonus, `Downed` state, and immediate post-fight shared XP + ~25% celebratory level-up recovery); verify unit tests cover hit/miss math, crits, revives, wipes, and level-up transitions.
- [x] 2.5 Implement the procedural dungeon graph and `10x8`–`14x10` room/obstacle generator sized to `30m` (3–4 rooms incl. boss) and `1h` (5–6 rooms incl. boss) with ~80% elapsed-time boss-climax pacing signal; verify unit tests confirm connected room graphs, valid spawn tiles, and pacing signal activation.

## 3. Auth, Smart TV Pairing & Lobby Flow

- [x] 3.1 Build the `/play` Firebase Auth screens supporting Google Sign-In, Email/Password, and Quick Guest Join (plus an account-upgrade flow linking a guest session to Google or Email/Password without losing character data); verify auth flows against the Firebase Auth emulator.
- [x] 3.2 Build the `/tv` zero-typing pairing view displaying a unique 6-letter room code, QR code pointing to `/play?room=<code>`, and one-click audio unlock control, paired with server room creation; verify opening `/tv` creates an active room and unlocks browser audio on click/OK.
- [x] 3.3 Implement Host TV claim, authorization checks (rejecting non-host config edits), and session setup UI (`30m`/`1h` duration, `Story`/`Normal`/`Hard`/`Nightmare` difficulty) transitioning `/tv` to the Lobby QR screen; verify with server handler tests and manual browser flow.
- [x] 3.4 Build the lobby character creator (Race, Class allowing duplicates, Name), real-time `/tv` party roster cards, Ready sync, and Host `Start Game` transition; verify two phone tabs joining the same room sync ready states immediately and cannot start until all joined players are ready.

## 4. Shared 2D Pixel Canvas & Exploration + Voice Loop

- [x] 4.1 Implement the shared HTML5 2D `<canvas>` nearest-neighbor pixel renderer (`imageSmoothingEnabled = false`) with pixel tile/obstacle/prop/sprite sheets, enemy telegraph overlays, ghost path overlays, and touch hit-testing shared by `/tv` and `/play`; verify crisp rendering at TV (`1920x1080`) and phone (`390x844`) viewports with matching tile coordinates.
- [x] 4.2 Build the `/tv` layout (2D pixel dungeon on the left + right-hand Combat & Story Log sidebar) and wire Socket.IO auto-reconnect with full `room:hydrate` snapshots (including remaining active timer ms); verify killing and reconnecting a client mid-session restores exact state without loss.
- [x] 4.3 Implement the new-party AI-narrated Origin Story sequence on game start with TV TTS audio playback, mute/text-only toggle, and automatic transition into Room 1; verify Origin Story text logs on `/tv` and triggers TTS playback (or clean muted fallback).
- [x] 4.4 Implement the server-authoritative exploration voice state machine (`IDLE -> LEAD_CAPTURING -> REACT_WINDOW -> REACT_CAPTURING -> RESOLVING_AI_DM`) enforcing the unified 3-second `+1 React` window (strictly 1 Lead + 1 Reactor, no chains) for both counter-actions and pausing door transitions to prep; verify unit tests with fake timers cover simultaneous press, post-transcript react, third-player rejection, and door pause/auto-enter.
- [x] 4.5 Build the `/play` exploration controls (Push-to-Talk `MediaRecorder` upload -> Gemini STT, typed text input, and `Inspect`/`Loot`/`Rest`/`Next Room` quick chips) plus deterministic skill/opposed checks rolled on `/tv`, Dungeon Rest (25% HP/MP vs. Difficulty-scaled ambush), and seamless room-to-combat transition; verify with server tests covering skill check rolls, safe rest, and ambush trigger.

## 5. Phased Simultaneous Grid Combat

- [x] 5.1 Implement Phase 0 enemy intent telegraphing and Phase 1 simultaneous planning with live Shared Ghost Plans broadcast to `/tv` and server-enforced teammate destination tile lockout on `/play` mini-grids; verify two connected phones cannot claim the same destination tile and `/tv` shows both ghost plans live.
- [x] 5.2 Build the `/play` combat HUD with the zoomed interactive mini-grid and 4-button action palette (`Attack`, `Defend`, `Abilities` combining skills/magic + `First Aid`, `Item` showing personal inventory), plus Lock In and round timer auto-lock; verify all 7 classes display their valid actions, *Blood Tap*, *Twin Blessing*, and `First Aid` (1 MP).
- [x] 5.3 Implement Option A phased resolution on the server (`Defend & Buffs -> Player Move -> Player Actions -> Enemy Phase`), combat log formatting on `/tv`, `Downed` revival via `First Aid`/items/White Wizard ranged revive, full party wipe summary, and no inter-room auto-heal; verify server tests cover each phase ordering, buff/MP regen timing, `Downed` revival, wipe detection, and preserved HP/MP post-fight.
- [x] 5.4 Implement the 5-second Overkill prompt when a targeted enemy dies earlier in the same resolution phase, offering `Retarget` (valid foes in range) or `Defend` with automatic `Defend` + MP refund on timeout; verify unit tests with fake timers cover prompt retargeting, timeout fallback with MP refund, and no-valid-target auto-`Defend`.
- [x] 5.5 Implement post-fight Victory summary distributing shared party XP, class-matched personal drops into individual inventories, immediate post-fight celebratory level-up (~25% HP/MP boost + modal), Lv 4 Perk Choice #1 selection, and Lv 5 Signature Upgrade I; verify tests confirm personal loot isolation, equal XP, and perk persistence to Firestore.

## 6. End-to-End Integration Verification

- [x] 6.1 Write multi-client Socket.IO integration tests simulating one `/tv` client and two `/play` clients through pairing, lobby ready, Origin Story, exploration action + 3s `+1 React` interrupt, door pause/enter, phased combat round with ghost plans & tile lockout, 5s Overkill prompt, victory loot, and reconnect hydration; verify the full suite passes via `npm test`.
- [x] 6.2 Perform an end-to-end manual walkthrough of a complete `30m` dungeon session using mock AI (and verify once with real Gemini API key + TV audio unlock) from `/tv` QR pairing through boss defeat or party wipe; record any visual or pacing issues found.
