import { randomUUID } from 'node:crypto';
import {
  addItemToInventory,
  CONSUMABLE_DEFS,
  createSeededRng,
  ensureStoryState,
  EQUIPMENT_DEFS,
  getConsumablePrice,
  getEquipmentPrice,
  getPartyTier,
  getSellPrice,
  isEquipmentEligibleForClass,
  pickUniqueRelicForTier,
  removeItemFromInventory,
  TOWN_NPC_ATTITUDES,
  type ActiveTownDialogue,
  type BiomeId,
  type CharacterDoc,
  type Difficulty,
  type QuestOffer,
  type SessionDurationMinutes,
  type ShopListing,
  type TownNpc,
  type TownNpcAttitude,
  type TownState,
} from '@dungeon/shared';
import type { AiDmProvider } from '../ai/aiDmProvider.js';
import { buildCompactStorySummary } from '../ai/dmPrompts.js';
import { getAveragePartyLevel, type ActiveRoom, type RoomEmitter } from './types.js';

export const TOWN_NPC_REACT_WINDOW_MS = 3000;

const TOWN_NPC_TEMPLATES: ReadonlyArray<{
  id: string;
  name: string;
  role: string;
  archetype: TownNpc['archetype'];
  greeting: string;
  personality: string;
}> = [
  {
    id: 'npc_innkeeper',
    name: 'Maren Ironkettle',
    role: 'Innkeeper',
    archetype: 'innkeeper',
    greeting: 'Pull up a stool, heroes—my hearth stays warm, and travelers spill secrets after two mugs.',
    personality: 'Warm, sharp-eyed tavern owner who knows every mercenary rumor.',
  },
  {
    id: 'npc_informant',
    name: 'Vex the Whisper',
    role: 'Hooded Informant',
    archetype: 'informant',
    greeting: 'Coin buys maps; courage buys truth. Which brings you to my dark corner?',
    personality: 'Dry-witted smuggler tracking your Nemesis’s agents for a price.',
  },
  {
    id: 'npc_mercenary',
    name: 'Captain Orin',
    role: 'Sellsword Veteran',
    archetype: 'mercenary',
    greeting: 'Think you’re tough enough for the deep vaults? Watch your tone or prove it.',
    personality: 'Blunt, proud veteran with a hair-trigger temper and deep knowledge of lost relics.',
  },
  {
    id: 'npc_archivist',
    name: 'Sera Quillbane',
    role: 'Rune Archivist',
    archetype: 'archivist',
    greeting: 'Every shard you drag up from below adds another line to the forbidden ledger.',
    personality: 'Intense scholar eager to decode clues and trade leads on ancient vaults.',
  },
];

const BIOME_LABELS: Record<BiomeId, string> = {
  sunken_crypt: 'Sunken Ruins',
  lava_vault: 'Volcanic Keep',
  frozen_sanctum: 'Frozen Crypt',
  mossy_ruins: 'Mossy Ruins',
  astral_spire: 'Astral Vault',
};

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const QUEST_TEMPLATES: Array<{
  title: string;
  biome: string;
  biomeId: BiomeId;
  hook: string;
  bossTeaser: string;
  recommendedDuration: SessionDurationMinutes;
}> = [
  {
    title: 'Citadel of Scarlet Ash',
    biome: 'Volcanic Keep',
    biomeId: 'lava_vault',
    hook: 'Ash-draped banners signal a warlord awakening beneath the basalt foundry.',
    bossTeaser: 'Slay the armored warlord before molten seals shatter.',
    recommendedDuration: 60,
  },
  {
    title: 'Sanctum of Whispering Frost',
    biome: 'Frozen Crypt',
    biomeId: 'frozen_sanctum',
    hook: 'Pilgrims vanished past the ice-locked vault where ancient runes still hum.',
    bossTeaser: 'Confront the frostbound archon at the heart of the spire.',
    recommendedDuration: 120,
  },
  {
    title: 'Catacombs of the Hollow Crown',
    biome: 'Sunken Ruins',
    biomeId: 'sunken_crypt',
    hook: 'A stolen relic pulses under damp flagstones, calling dark servants home.',
    bossTeaser: 'Break the curse and reclaim the shattered crown.',
    recommendedDuration: 30,
  },
  {
    title: 'Overgrown Vault of Thorns',
    biome: 'Mossy Ruins',
    biomeId: 'mossy_ruins',
    hook: 'Ancient roots split the temple vaults where glowing spores drift between pillars.',
    bossTeaser: 'Best the thornbound guardian holding the sanctuary heart.',
    recommendedDuration: 60,
  },
  {
    title: 'Spire of the Eclipse',
    biome: 'Astral Vault',
    biomeId: 'astral_spire',
    hook: 'Starlight turns crimson above the obelisk as forbidden portals widen.',
    bossTeaser: 'Seal the astral rift and defeat its sovereign.',
    recommendedDuration: 0,
  },
];

export interface TownControllerDeps {
  emitter: RoomEmitter;
  ai?: AiDmProvider;
  npcReactWindowMs?: number;
  onTriggerTownBrawl?: (room: ActiveRoom, reason: string) => Promise<void>;
}

export class TownController {
  constructor(private readonly deps: TownControllerDeps) {}

  buildMarketListingsForCharacter(
    char: CharacterDoc,
    shopSeed: string,
    tier: 1 | 2 | 3 | 4,
  ): ShopListing[] {
    const rng = createSeededRng(hashString(`${shopSeed}:${char.classId}:${tier}`));
    const listings: ShopListing[] = [];

    const eligibleEquip = Object.values(EQUIPMENT_DEFS).filter(
      (item) =>
        !item.unique &&
        item.tier === tier &&
        isEquipmentEligibleForClass(item, char.classId),
    );
    const bySlot = {
      weapon: eligibleEquip.filter((i) => i.slot === 'weapon'),
      armor: eligibleEquip.filter((i) => i.slot === 'armor'),
      trinket: eligibleEquip.filter((i) => i.slot === 'trinket'),
    };

    for (const slot of ['weapon', 'armor', 'trinket'] as const) {
      const pool = bySlot[slot];
      const picks = pool.length <= 2 ? pool : [pool[rng.int(0, pool.length - 1)]!];
      for (const item of picks) {
        listings.push({
          listingId: `eq:${item.id}`,
          itemKind: 'equipment',
          itemId: item.id,
          name: item.name,
          description: item.description,
          price: getEquipmentPrice(item),
          rarity: item.rarity,
          slot: item.slot,
          tier: item.tier,
        });
      }
    }

    const consumableIds =
      tier === 1
        ? ['minor_health_potion', 'minor_mana_vial', 'revival_tonic', 'antidote', 'fire_flask']
        : tier === 2
          ? ['minor_health_potion', 'greater_health_potion', 'greater_mana_vial', 'revival_tonic', 'fire_flask']
          : ['greater_health_potion', 'greater_mana_vial', 'elixir_of_renewal', 'storm_flask'];

    for (const cid of consumableIds) {
      const c = CONSUMABLE_DEFS[cid];
      if (!c) continue;
      listings.push({
        listingId: `con:${c.id}`,
        itemKind: 'consumable',
        itemId: c.id,
        name: c.name,
        description: c.description,
        price: getConsumablePrice(c),
        rarity: c.rarity,
      });
    }

    return listings;
  }

  buildQuestOffers(
    shopSeed: string,
    tier: 1 | 2 | 3 | 4,
    difficulty: Difficulty,
  ): QuestOffer[] {
    const rng = createSeededRng(hashString(`quests:${shopSeed}:${tier}`));
    const shuffled = [...QUEST_TEMPLATES].sort(() => rng.next() - 0.5);
    return shuffled.slice(0, 3).map((q, idx) => ({
      id: `quest_${tier}_${idx + 1}`,
      title: q.title,
      hook: q.hook,
      biome: q.biome,
      biomeId: q.biomeId,
      tier,
      recommendedDuration: q.recommendedDuration,
      difficulty,
      bossTeaser: q.bossTeaser,
    }));
  }

  refreshMarketForCharacter(room: ActiveRoom, char: CharacterDoc): void {
    if (!room.town) return;
    room.town.marketByCharacterId[char.id] = this.buildMarketListingsForCharacter(
      char,
      room.town.shopSeed,
      room.town.tier,
    );
  }

  async enterTown(room: ActiveRoom, opts?: { shopSeed?: string; silent?: boolean }): Promise<TownState> {
    const avgLevel = getAveragePartyLevel(room.characters);
    const tier = getPartyTier(avgLevel);
    const shopSeed = opts?.shopSeed ?? randomUUID();

    const rng = createSeededRng(hashString(`${shopSeed}:npcs`));
    const shuffledNpcs = [...TOWN_NPC_TEMPLATES].sort(() => rng.next() - 0.5);
    const npcs: TownNpc[] = shuffledNpcs.slice(0, 3).map((n) => ({
      ...n,
      exchangesUsed: 0,
      maxExchanges: 2,
    }));

    const quests = this.buildQuestOffers(shopSeed, tier, room.difficulty);
    if (room.party) {
      const story = ensureStoryState(room.party, tier);
      // Merge persisted special NPC quests
      for (const sq of story.specialQuests) {
        if (!quests.some((q) => q.id === sq.id)) {
          quests.unshift(structuredClone(sq));
        }
      }
      // Attach Nemesis Showdown quest once trail reaches threshold
      if (story.nemesis.trailProgress >= story.nemesis.trailThreshold) {
        const showdownId = `nemesis_showdown_${story.nemesis.id}`;
        if (!quests.some((q) => q.id === showdownId)) {
          const trophy = pickUniqueRelicForTier(
            tier,
            `${story.nemesis.id}:trophy`,
            story.unlockedRelics,
          );
          quests.unshift({
            id: showdownId,
            title: `Showdown: ${story.nemesis.name} ${story.nemesis.title}`,
            hook: `${story.nemesis.motive} Tracked down after ${story.nemesis.trailProgress}/${story.nemesis.trailThreshold} clues!`,
            biome: BIOME_LABELS[story.nemesis.biomeId],
            biomeId: story.nemesis.biomeId,
            tier,
            recommendedDuration: 60,
            difficulty: room.difficulty,
            bossTeaser: `Confront ${story.nemesis.name} ${story.nemesis.title} and end this campaign arc!`,
            isSpecial: true,
            isNemesisShowdown: true,
            uniqueReward: trophy,
            clues: story.activeClues.slice(-2).map((c) => c.text),
          });
        }
      }
      // Attach matching clues onto quest cards
      for (const q of quests) {
        const matching = story.activeClues
          .filter((c) => c.targetQuestId === q.id)
          .map((c) => c.text);
        if (matching.length > 0) {
          q.clues = Array.from(new Set([...(q.clues ?? []), ...matching]));
        }
      }
    }

    const marketByCharacterId: Record<string, ShopListing[]> = {};
    for (const char of Object.values(room.characters)) {
      marketByCharacterId[char.id] = this.buildMarketListingsForCharacter(char, shopSeed, tier);
    }

    const town: TownState = {
      shopSeed,
      tier,
      quests,
      selectedQuestId: quests[0]?.id ?? null,
      selectedDuration: room.targetDurationMinutes,
      selectedDifficulty: room.difficulty,
      marketByCharacterId,
      innRested: false,
      npcs,
      brawlUsed: false,
      activeDialogue: null,
    };

    room.town = town;
    room.combat = null;
    room.dungeonGraph = null;
    room.currentRoomId = null;
    room.heroPositions = {};
    room.startedAtMs = null;
    room.elapsedSeconds = 0;
    room.status = 'town';
    if (room.party) {
      room.party.tier = tier;
      room.party.townState = { unlocked: true, shopSeed };
    }
    for (const p of room.players.values()) {
      p.ready = false;
    }

    if (!opts?.silent) {
      const isFirstVisit = (room.party?.completedDungeons ?? 0) === 0;
      this.deps.emitter.appendLog(room, {
        kind: 'narration',
        speaker: 'DM',
        text: isFirstVisit
          ? `Welcome to the Town Hub (Tier ${tier}). Spend your starting gold at the Market, rest at the Inn, and pick your first quest on the Quest Board!`
          : `The party returns to the Town Hub (Tier ${tier}). Rest at the Inn, visit the Rune & Gear Market, and pick your next quest on the Quest Board!`,
      });
    }

    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return town;
  }

  async innRest(room: ActiveRoom, uid: string): Promise<{ ok: boolean; error?: string }> {
    if (room.status !== 'town' || !room.town) {
      return { ok: false, error: 'You must be in the Town Hub to rest at the Inn.' };
    }
    const actor = room.players.get(uid);
    if (!actor) return { ok: false, error: 'Player not found.' };

    for (const char of Object.values(room.characters)) {
      char.currentHp = char.maxHp;
      char.currentMp = char.maxMp;
      char.relentlessUsedInDungeon = false;
    }
    room.town.innRested = true;
    this.deps.emitter.appendLog(room, {
      kind: 'system',
      speaker: actor.characterName ?? actor.displayName,
      text: 'The party rests warmly at the Town Inn — 100% HP/MP restored and once-per-dungeon passives refreshed! (Zero ambush risk)',
    });
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  async buyItem(
    room: ActiveRoom,
    uid: string,
    listingId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (room.status !== 'town' || !room.town) {
      return { ok: false, error: 'Market is only open in Town.' };
    }
    const player = room.players.get(uid);
    const char = player?.characterId ? room.characters[player.characterId] : undefined;
    if (!char) return { ok: false, error: 'Character not found.' };

    const listings = room.town.marketByCharacterId[char.id] ?? [];
    const listing = listings.find((l) => l.listingId === listingId);
    if (!listing) return { ok: false, error: 'Item is not available in your Market.' };
    if (char.gold < listing.price) {
      return { ok: false, error: `Need ${listing.price}g (you have ${char.gold}g).` };
    }

    char.gold -= listing.price;
    const invKey =
      listing.itemKind === 'equipment' ? `equip:${listing.itemId}` : listing.itemId;
    char.inventory = addItemToInventory(char.inventory, invKey, 1);

    this.deps.emitter.appendLog(room, {
      kind: 'loot',
      speaker: char.name,
      text: `Bought ${listing.name} for ${listing.price}g.`,
    });
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  async sellItem(
    room: ActiveRoom,
    uid: string,
    itemId: string,
  ): Promise<{ ok: boolean; error?: string; goldGained?: number }> {
    if (room.status !== 'town' || !room.town) {
      return { ok: false, error: 'Market is only open in Town.' };
    }
    const player = room.players.get(uid);
    const char = player?.characterId ? room.characters[player.characterId] : undefined;
    if (!char) return { ok: false, error: 'Character not found.' };

    const isEquip = itemId.startsWith('equip:');
    const rawId = isEquip ? itemId.slice(6) : itemId;
    const buyPrice = isEquip
      ? EQUIPMENT_DEFS[rawId]
        ? getEquipmentPrice(EQUIPMENT_DEFS[rawId]!)
        : null
      : CONSUMABLE_DEFS[rawId]
        ? getConsumablePrice(CONSUMABLE_DEFS[rawId]!)
        : null;
    if (buyPrice === null) return { ok: false, error: 'Unknown item.' };

    const nextInv = removeItemFromInventory(char.inventory, itemId, 1);
    if (!nextInv) return { ok: false, error: 'Item not found in your bag.' };

    const gain = getSellPrice(buyPrice);
    char.inventory = nextInv;
    char.gold += gain;
    const name = isEquip
      ? EQUIPMENT_DEFS[rawId]?.name ?? rawId
      : CONSUMABLE_DEFS[rawId]?.name ?? rawId;

    this.deps.emitter.appendLog(room, {
      kind: 'loot',
      speaker: char.name,
      text: `Sold ${name} for ${gain}g.`,
    });
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true, goldGained: gain };
  }

  async selectQuest(
    room: ActiveRoom,
    uid: string,
    data: {
      questId: string;
      durationMinutes?: SessionDurationMinutes;
      difficulty?: Difficulty;
    },
  ): Promise<{ ok: boolean; error?: string }> {
    if (room.status !== 'town' || !room.town) {
      return { ok: false, error: 'Quest Board is only open in Town.' };
    }
    if (room.hostUid !== uid) {
      return { ok: false, error: 'Only the Host can pick the next quest.' };
    }
    const quest = room.town.quests.find((q) => q.id === data.questId);
    if (!quest) return { ok: false, error: 'Quest not found.' };

    room.town.selectedQuestId = quest.id;
    if (data.durationMinutes !== undefined) {
      room.town.selectedDuration = data.durationMinutes;
      room.targetDurationMinutes = data.durationMinutes;
    }
    if (data.difficulty !== undefined) {
      room.town.selectedDifficulty = data.difficulty;
      room.difficulty = data.difficulty;
    }
    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  setReady(
    room: ActiveRoom,
    uid: string,
    ready: boolean,
  ): { ok: boolean; error?: string } {
    if (room.status !== 'town') {
      return { ok: false, error: 'Not in Town Hub.' };
    }
    const player = room.players.get(uid);
    if (!player?.characterId) return { ok: false, error: 'Character not found.' };
    if (ready && (room.pendingPerkLevels[player.characterId]?.length ?? 0) > 0) {
      return { ok: false, error: 'Select all pending perks before readying up.' };
    }
    player.ready = ready;
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  private clearDialogueTimer(room: ActiveRoom): void {
    if (room.townDialogueTimer) {
      clearTimeout(room.townDialogueTimer);
      room.townDialogueTimer = null;
    }
  }

  startNpcTalk(
    room: ActiveRoom,
    uid: string,
    npcId: string,
  ): { ok: boolean; error?: string } {
    if (room.status !== 'town' || !room.town) {
      return { ok: false, error: 'You must be in Town to talk to NPCs.' };
    }
    const player = room.players.get(uid);
    const char = player?.characterId ? room.characters[player.characterId] : undefined;
    if (!char) return { ok: false, error: 'Character not found.' };
    const npc = room.town.npcs?.find((n) => n.id === npcId);
    if (!npc) return { ok: false, error: 'NPC not found in Town.' };
    if (npc.exchangesUsed >= npc.maxExchanges) {
      return { ok: false, error: `${npc.name} has nothing more to share this visit.` };
    }
    const curr = room.town.activeDialogue;
    if (curr && curr.phase !== 'idle' && curr.phase !== 'resolved') {
      return { ok: false, error: 'Another conversation is already in progress.' };
    }

    this.clearDialogueTimer(room);
    room.town.activeDialogue = {
      npcId: npc.id,
      npcName: npc.name,
      npcRole: npc.role,
      phase: 'lead_recording',
      lead: { characterId: char.id, characterName: char.name, text: '' },
      reactorCharacterId: null,
      reactorCharacterName: null,
      reactor: null,
      windowExpiresAt: null,
    };
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  async submitNpcTalk(
    room: ActiveRoom,
    uid: string,
    data: {
      npcId: string;
      text?: string;
      attitude?: TownNpcAttitude;
      audioBase64?: string;
      mimeType?: string;
    },
  ): Promise<{ ok: boolean; error?: string; transcript?: string }> {
    if (room.status !== 'town' || !room.town) {
      return { ok: false, error: 'Not in Town.' };
    }
    const player = room.players.get(uid);
    const char = player?.characterId ? room.characters[player.characterId] : undefined;
    if (!char) return { ok: false, error: 'Character not found.' };
    const npc = room.town.npcs?.find((n) => n.id === data.npcId);
    if (!npc) return { ok: false, error: 'NPC not found.' };
    if (npc.exchangesUsed >= npc.maxExchanges) {
      return { ok: false, error: `${npc.name} has nothing more to share this visit.` };
    }

    const curr = room.town.activeDialogue;
    if (
      curr &&
      curr.phase !== 'idle' &&
      curr.phase !== 'resolved' &&
      !(curr.phase === 'lead_recording' && curr.lead?.characterId === char.id)
    ) {
      return { ok: false, error: 'Another conversation is already underway.' };
    }

    let line = data.text?.trim() ?? '';
    if (!line && data.audioBase64 && this.deps.ai) {
      try {
        line = (
          await this.deps.ai.transcribeAudio(data.audioBase64, data.mimeType ?? 'audio/webm')
        ).trim();
      } catch {
        line = '';
      }
    }
    if (!line && data.attitude) {
      line =
        TOWN_NPC_ATTITUDES.find((a) => a.id === data.attitude)?.promptText ??
        'We ask what rumors are swirling around town.';
    }
    if (!line) {
      return { ok: false, error: 'Say something or tap an attitude chip.' };
    }

    this.clearDialogueTimer(room);
    const windowMs = this.deps.npcReactWindowMs ?? TOWN_NPC_REACT_WINDOW_MS;
    const active: ActiveTownDialogue = {
      npcId: npc.id,
      npcName: npc.name,
      npcRole: npc.role,
      phase: 'react_window',
      lead: {
        characterId: char.id,
        characterName: char.name,
        text: line.slice(0, 240),
        attitude: data.attitude,
      },
      reactorCharacterId: null,
      reactorCharacterName: null,
      reactor: null,
      windowExpiresAt: Date.now() + windowMs,
    };
    room.town.activeDialogue = active;

    const connectedOthers = Array.from(room.players.values()).some(
      (p) => p.connected && p.uid !== uid && p.characterId,
    );
    if (!connectedOthers) {
      await this.resolveNpcExchange(room);
      return { ok: true, transcript: line };
    }

    this.deps.emitter.broadcastHydrate(room);
    room.townDialogueTimer = setTimeout(() => {
      void this.resolveNpcExchange(room);
    }, windowMs);
    return { ok: true, transcript: line };
  }

  startNpcReact(room: ActiveRoom, uid: string): { ok: boolean; error?: string } {
    const dlg = room.town?.activeDialogue;
    if (room.status !== 'town' || !dlg || dlg.phase !== 'react_window') {
      return { ok: false, error: 'No NPC reaction window is open.' };
    }
    const player = room.players.get(uid);
    const char = player?.characterId ? room.characters[player.characterId] : undefined;
    if (!char) return { ok: false, error: 'Character not found.' };
    if (dlg.lead?.characterId === char.id) {
      return { ok: false, error: 'Wait for a teammate to react.' };
    }
    if (dlg.reactorCharacterId) {
      return { ok: false, error: 'Only one teammate can react!' };
    }

    this.clearDialogueTimer(room);
    dlg.reactorCharacterId = char.id;
    dlg.reactorCharacterName = char.name;
    dlg.phase = 'react_recording';
    dlg.windowExpiresAt = null;
    this.deps.emitter.broadcastHydrate(room);
    return { ok: true };
  }

  async submitNpcReact(
    room: ActiveRoom,
    uid: string,
    data: { text?: string; audioBase64?: string; mimeType?: string },
  ): Promise<{ ok: boolean; error?: string }> {
    const dlg = room.town?.activeDialogue;
    if (room.status !== 'town' || !dlg || dlg.phase !== 'react_recording') {
      return { ok: false, error: 'Not currently recording a reaction.' };
    }
    const player = room.players.get(uid);
    const char = player?.characterId ? room.characters[player.characterId] : undefined;
    if (!char || dlg.reactorCharacterId !== char.id) {
      return { ok: false, error: 'Only the reacting teammate can submit.' };
    }
    let line = data.text?.trim() ?? '';
    if (!line && data.audioBase64 && this.deps.ai) {
      try {
        line = (
          await this.deps.ai.transcribeAudio(data.audioBase64, data.mimeType ?? 'audio/webm')
        ).trim();
      } catch {
        line = '';
      }
    }
    if (!line) {
      line = 'I back them up with a sharp look!';
    }
    dlg.reactor = {
      characterId: char.id,
      characterName: char.name,
      text: line.slice(0, 200),
    };
    await this.resolveNpcExchange(room);
    return { ok: true };
  }

  async resolveNpcExchange(room: ActiveRoom): Promise<void> {
    this.clearDialogueTimer(room);
    if (!room.town?.activeDialogue || !room.town.activeDialogue.lead) return;
    const dlg = room.town.activeDialogue;
    const npc = room.town.npcs?.find((n) => n.id === dlg.npcId);
    if (!npc) return;

    dlg.phase = 'resolving';
    dlg.windowExpiresAt = null;
    this.deps.emitter.broadcastHydrate(room);

    const tier = room.town.tier;
    const story = room.party ? ensureStoryState(room.party, tier) : null;
    const promptInput = {
      npc: {
        name: npc.name,
        role: npc.role,
        personality: npc.personality,
        exchangesUsed: npc.exchangesUsed,
      },
      partyName: room.party?.name ?? 'Rune Masters',
      tier,
      storySummary: buildCompactStorySummary(
        story,
        null,
        room.party?.originStory ?? room.originStory,
      ),
      brawlUsed: Boolean(room.town.brawlUsed),
      quests: room.town.quests.map((q) => ({ id: q.id, title: q.title, biomeId: q.biomeId })),
      lead: {
        characterName: dlg.lead!.characterName,
        text: dlg.lead!.text,
        attitude: dlg.lead!.attitude,
      },
      reactor: dlg.reactor
        ? { characterName: dlg.reactor.characterName, text: dlg.reactor.text }
        : null,
    };

    const res = this.deps.ai
      ? await this.deps.ai.resolveTownNpc(promptInput)
      : {
          reply: `${npc.name} leans close over the tankard. "Watch the old crypt road—your foe pays spies in town."`,
          outcome: 'clue' as const,
          clueText: `Rumor from ${npc.name}: the Nemesis's agents operate out of the border vaults.`,
          advancesNemesis: true,
        };

    // Enforce once-per-Town-visit brawl cap server-side!
    let outcome = res.outcome;
    if (outcome === 'brawl' && room.town.brawlUsed) {
      outcome = 'clue';
    }

    npc.exchangesUsed = Math.min(npc.maxExchanges, npc.exchangesUsed + 1);
    npc.lastReply = res.reply;
    npc.lastOutcome = outcome;

    const nowIso = new Date().toISOString();
    let outcomeSummary = '';

    if (outcome === 'brawl') {
      room.town.brawlUsed = true;
      const reason =
        res.brawlReason ?? `${dlg.lead!.characterName} sparked a brawl with ${npc.name}!`;
      outcomeSummary = `Tavern Brawl started! ${reason}`;
      if (story) {
        story.chronicle = [
          ...story.chronicle.slice(-19),
          {
            id: randomUUID(),
            timestamp: nowIso,
            kind: 'brawl',
            title: `Brawl with ${npc.name}`,
            summary: reason,
          },
        ];
      }
      this.deps.emitter.appendLog(room, {
        kind: 'narration',
        speaker: npc.name,
        text: res.reply,
      });
      if (this.deps.ai) {
        void this.deps.ai
          .synthesizeSpeech(res.reply)
          .then((audio) =>
            this.deps.emitter.emitTts(room, {
              id: randomUUID(),
              text: res.reply,
              audioBase64: audio.audioBase64,
              mimeType: audio.mimeType,
            }),
          )
          .catch(() => {});
      }
      if (this.deps.onTriggerTownBrawl) {
        await this.deps.onTriggerTownBrawl(room, reason);
        return;
      }
    } else if (outcome === 'quest') {
      const biomeId: BiomeId = res.biomeId ?? 'lava_vault';
      const relic = pickUniqueRelicForTier(
        tier,
        `${npc.id}:${randomUUID()}`,
        story?.unlockedRelics ?? [],
        res.relicName,
      );
      const specialQuest: QuestOffer = {
        id: `special_${randomUUID().slice(0, 8)}`,
        title: res.questTitle ?? `${npc.name}'s Secret Contract`,
        hook:
          res.questHook ??
          `Uncovered during a conversation with ${npc.name}. Clear the vault to claim ${relic.name}!`,
        biome: BIOME_LABELS[biomeId],
        biomeId,
        tier,
        recommendedDuration: 60,
        difficulty: room.difficulty,
        bossTeaser: `Defeat the vault guardian to claim ${relic.name}.`,
        isSpecial: true,
        uniqueReward: relic,
        sourceNpcName: npc.name,
      };
      room.town.quests.unshift(specialQuest);
      if (story) {
        story.specialQuests = [specialQuest, ...story.specialQuests.slice(0, 2)];
        story.chronicle = [
          ...story.chronicle.slice(-19),
          {
            id: randomUUID(),
            timestamp: nowIso,
            kind: 'quest',
            title: `Unlocked Quest: ${specialQuest.title}`,
            summary: `Reward: ${relic.name} (from ${npc.name})`,
          },
        ];
      }
      outcomeSummary = `New Quest unlocked: "${specialQuest.title}" (Unique Relic: ${relic.name})!`;
    } else if (outcome === 'clue') {
      const clueText =
        res.clueText ??
        `${npc.name}'s tip: watch the hidden shrines tied to ${story?.nemesis.name ?? 'your Nemesis'}.`;
      const targetQuest =
        (res.targetQuestId ? room.town.quests.find((q) => q.id === res.targetQuestId) : undefined) ??
        room.town.quests[0];
      if (targetQuest) {
        targetQuest.clues = Array.from(new Set([...(targetQuest.clues ?? []), clueText]));
      }
      if (story) {
        story.activeClues = [
          ...story.activeClues.slice(-7),
          {
            id: randomUUID(),
            text: clueText,
            targetQuestId: targetQuest?.id,
            advancesNemesis: res.advancesNemesis ?? true,
            source: 'town_npc',
            createdAt: nowIso,
          },
        ];
        if (res.advancesNemesis ?? true) {
          story.nemesis.trailProgress = Math.min(
            story.nemesis.trailThreshold,
            story.nemesis.trailProgress + 1,
          );
        }
        story.chronicle = [
          ...story.chronicle.slice(-19),
          {
            id: randomUUID(),
            timestamp: nowIso,
            kind: 'clue',
            title: `Clue from ${npc.name}`,
            summary: clueText,
          },
        ];
        // Refresh Nemesis Showdown offer immediately if threshold reached!
        if (story.nemesis.trailProgress >= story.nemesis.trailThreshold) {
          const showdownId = `nemesis_showdown_${story.nemesis.id}`;
          if (!room.town.quests.some((q) => q.id === showdownId)) {
            const trophy = pickUniqueRelicForTier(
              tier,
              `${story.nemesis.id}:trophy`,
              story.unlockedRelics,
            );
            room.town.quests.unshift({
              id: showdownId,
              title: `Showdown: ${story.nemesis.name} ${story.nemesis.title}`,
              hook: `${story.nemesis.motive} Tracked down!`,
              biome: BIOME_LABELS[story.nemesis.biomeId],
              biomeId: story.nemesis.biomeId,
              tier,
              recommendedDuration: 60,
              difficulty: room.difficulty,
              bossTeaser: `End ${story.nemesis.name}'s reign!`,
              isSpecial: true,
              isNemesisShowdown: true,
              uniqueReward: trophy,
            });
          }
        }
      }
      outcomeSummary = `Clue learned${res.advancesNemesis !== false ? ' (+1 Nemesis Trail)' : ''}: ${clueText}`;
    } else {
      outcomeSummary = `${npc.name} shared a word of caution.`;
    }

    dlg.phase = 'resolved';
    dlg.lastReply = res.reply;
    dlg.lastOutcome = outcome;
    dlg.outcomeSummary = outcomeSummary;

    this.deps.emitter.appendLog(room, {
      kind: 'narration',
      speaker: npc.name,
      text: `${res.reply}${outcomeSummary ? ` [${outcomeSummary}]` : ''}`,
    });
    if (this.deps.ai) {
      void this.deps.ai
        .synthesizeSpeech(res.reply)
        .then((audio) =>
          this.deps.emitter.emitTts(room, {
            id: randomUUID(),
            text: res.reply,
            audioBase64: audio.audioBase64,
            mimeType: audio.mimeType,
          }),
        )
        .catch(() => {});
    }

    await this.deps.emitter.persist(room);
    this.deps.emitter.broadcastHydrate(room);
  }

  closeNpcDialogue(room: ActiveRoom): { ok: boolean } {
    this.clearDialogueTimer(room);
    if (room.town) {
      room.town.activeDialogue = null;
      this.deps.emitter.broadcastHydrate(room);
    }
    return { ok: true };
  }

  async embark(
    room: ActiveRoom,
    uid: string,
    launchDungeon: (quest?: QuestOffer) => Promise<{ ok: boolean; error?: string }>,
  ): Promise<{ ok: boolean; error?: string }> {
    if (room.status !== 'town' || !room.town) {
      return { ok: false, error: 'Not currently in Town Hub.' };
    }
    if (room.hostUid !== uid) {
      return { ok: false, error: 'Only the Host can embark on the next quest.' };
    }
    const players = Array.from(room.players.values());
    if (players.length === 0 || !players.every((p) => p.ready && p.characterId)) {
      return { ok: false, error: 'All players in Town must mark Ready before embarking.' };
    }

    this.clearDialogueTimer(room);
    const quest = room.town.quests.find((q) => q.id === room.town?.selectedQuestId);
    room.targetDurationMinutes = room.town.selectedDuration;
    room.difficulty = room.town.selectedDifficulty;
    if (room.party) {
      room.party.difficulty = room.difficulty;
      room.party.townState.shopSeed = randomUUID();
    }
    room.town = null;
    return launchDungeon(quest);
  }
}
