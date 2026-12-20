import { randomUUID } from 'node:crypto';
import {
  addItemToInventory,
  CONSUMABLE_DEFS,
  createSeededRng,
  EQUIPMENT_DEFS,
  getConsumablePrice,
  getEquipmentPrice,
  getPartyTier,
  getSellPrice,
  isEquipmentEligibleForClass,
  removeItemFromInventory,
  type BiomeId,
  type CharacterDoc,
  type Difficulty,
  type QuestOffer,
  type SessionDurationMinutes,
  type ShopListing,
  type TownState,
} from '@dungeon/shared';
import { getAveragePartyLevel, type ActiveRoom, type RoomEmitter } from './types.js';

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
      (item) => item.tier === tier && isEquipmentEligibleForClass(item, char.classId),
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

    const quests = this.buildQuestOffers(shopSeed, tier, room.difficulty);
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

  async embark(
    room: ActiveRoom,
    uid: string,
    launchDungeon: (
      questTitle?: string,
      questHook?: string,
      questBiome?: BiomeId,
    ) => Promise<{ ok: boolean; error?: string }>,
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

    const quest = room.town.quests.find((q) => q.id === room.town?.selectedQuestId);
    room.targetDurationMinutes = room.town.selectedDuration;
    room.difficulty = room.town.selectedDifficulty;
    if (room.party) {
      room.party.difficulty = room.difficulty;
      room.party.townState.shopSeed = randomUUID();
    }
    room.town = null;
    return launchDungeon(quest?.title, quest?.hook, quest?.biomeId);
  }
}
