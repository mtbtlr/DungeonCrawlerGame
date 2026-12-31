import type {
  BiomeId,
  CampaignNemesis,
  CampaignStoryState,
  EquipmentItemDef,
  HeroTraitId,
  PartyBondId,
  PartyDoc,
  RoomDilemma,
  TownNpcAttitude,
  UniqueRelicReward,
} from '../types/schema.js';

export interface HeroTraitDef {
  id: HeroTraitId;
  label: string;
  tagline: string;
  promptHint: string;
}

export const HERO_TRAITS: ReadonlyArray<HeroTraitDef> = [
  {
    id: 'oathbound',
    label: 'Oathbound',
    tagline: 'Sworn to protect or avenge',
    promptHint: 'carries a sacred oath forged in battle',
  },
  {
    id: 'exiled_scholar',
    label: 'Exiled Scholar',
    tagline: 'Cast out for forbidden lore',
    promptHint: 'studies forbidden runes after exile from the academy',
  },
  {
    id: 'grudge_bearer',
    label: 'Grudge-Bearer',
    tagline: 'Owes someone a reckoning',
    promptHint: 'hunts an old rival who betrayed their kin',
  },
  {
    id: 'reluctant_hero',
    label: 'Reluctant Hero',
    tagline: 'Dragged in by fate',
    promptHint: 'never wanted glory but refuses to leave friends behind',
  },
  {
    id: 'relic_hunter',
    label: 'Relic Hunter',
    tagline: 'Chases lost artifacts',
    promptHint: 'risks any trap for legendary runes and relics',
  },
  {
    id: 'disgraced_noble',
    label: 'Disgraced Noble',
    tagline: 'Reclaiming a fallen name',
    promptHint: 'seeks to restore a tarnished family banner',
  },
];

export interface PartyBondDef {
  id: PartyBondId;
  label: string;
  tagline: string;
  promptHint: string;
}

export const PARTY_BONDS: ReadonlyArray<PartyBondDef> = [
  {
    id: 'ai_surprise',
    label: 'AI Surprise Me',
    tagline: 'Let the DM weave your fate',
    promptHint: 'bound by a sudden blood-red omen in the tavern',
  },
  {
    id: 'break_the_curse',
    label: 'Break the Curse',
    tagline: 'Lifting a spreading blight',
    promptHint: 'sworn to shatter an ancient curse haunting the realm',
  },
  {
    id: 'fallen_guild',
    label: 'Fallen Guild',
    tagline: 'Last survivors of an order',
    promptHint: 'the final remnants of a betrayed Rune Masters guild',
  },
  {
    id: 'bounty_hunters',
    label: 'Bounty Hunters',
    tagline: 'Gold, contracts, and trouble',
    promptHint: 'hired guns chasing the highest bounty on the frontier',
  },
  {
    id: 'border_wardens',
    label: 'Border Wardens',
    tagline: 'Defenders of the frontier',
    promptHint: 'dispatched to seal emerging crypts before they spill into town',
  },
];

export interface TownNpcAttitudeDef {
  id: TownNpcAttitude;
  label: string;
  promptText: string;
}

export const TOWN_NPC_ATTITUDES: ReadonlyArray<TownNpcAttitudeDef> = [
  {
    id: 'rumors',
    label: 'Ask Rumors',
    promptText: 'We buy a round and ask what whispers have drifted into town lately.',
  },
  {
    id: 'press',
    label: 'Press Hard',
    promptText: 'We lean in close and demand straight answers about what they are hiding.',
  },
  {
    id: 'bribe',
    label: 'Offer Coin',
    promptText: 'We slide a gleam of coin across the table for a lead worth our blades.',
  },
  {
    id: 'provoke',
    label: 'Provoke',
    promptText: 'We call out their nerve loud enough for the whole tavern to hear.',
  },
  {
    id: 'drink',
    label: 'Share a Drink',
    promptText: 'We raise our mugs, toast the fallen, and swap dungeon stories.',
  },
];

export interface NemesisTemplate {
  id: string;
  name: string;
  title: string;
  motive: string;
  scheme: string;
  biomeId: BiomeId;
  tier: 1 | 2 | 3 | 4;
  trailThreshold: number;
}

export const NEMESIS_TEMPLATES: ReadonlyArray<NemesisTemplate> = [
  {
    id: 'malakor_ash_binder',
    name: 'Malakor',
    title: 'the Ash-Binder',
    motive: 'To shatter the town’s wardstones and reclaim a drowned crown.',
    scheme: 'Sending grave-robbers and acolytes to siphon old Rune shrines.',
    biomeId: 'sunken_crypt',
    tier: 1,
    trailThreshold: 3,
  },
  {
    id: 'vespera_cinder_queen',
    name: 'Vespera',
    title: 'the Cinder Regent',
    motive: 'To temper a legion of obsidian knights inside the volcanic foundry.',
    scheme: 'Stockpiling cursed iron through smuggler rings beneath the keep.',
    biomeId: 'lava_vault',
    tier: 2,
    trailThreshold: 3,
  },
  {
    id: 'orion_frost_weaver',
    name: 'Orion',
    title: 'the Frostbound Archon',
    motive: 'To freeze the border valley under a timeless rune winter.',
    scheme: 'Awakening ancient glacial obelisks and hunting relic bearers.',
    biomeId: 'frozen_sanctum',
    tier: 3,
    trailThreshold: 3,
  },
  {
    id: 'nyx_eclipse_sovereign',
    name: 'Nyx',
    title: 'the Eclipse Sovereign',
    motive: 'To tear open the Astral Spire and rewrite the Rune covenant.',
    scheme: 'Turning every prior dungeon relic into a beacon for the rift.',
    biomeId: 'astral_spire',
    tier: 4,
    trailThreshold: 3,
  },
];

/**
 * Curated unique quest/nemesis reward relics across Tiers 1-4.
 * Universal (`allowedClasses` omitted) so any party member can equip them,
 * and tagged `unique: true` so they never appear in Market or random drops.
 */
export const UNIQUE_RELIC_EQUIPMENT_DEFS: Record<string, EquipmentItemDef> = {
  // Tier 1
  relic_t1_crimson_edge: {
    id: 'relic_t1_crimson_edge',
    name: 'Oathbreaker’s Crimson Edge',
    slot: 'weapon',
    rarity: 'rare',
    tier: 1,
    unique: true,
    description: 'Unique relic blade recovered from a tavern contract. Strikes true with a slight edge.',
    range: 1,
    damageDice: { count: 2, sides: 6, flat: 3 },
    damageKind: 'physical',
    modifiers: { attackBonus: 2, maxHp: 4 },
  },
  relic_t1_ember_cloak: {
    id: 'relic_t1_ember_cloak',
    name: 'Ash-Binder’s Mantle',
    slot: 'armor',
    rarity: 'rare',
    tier: 1,
    unique: true,
    description: 'Unique warded cloak seized from cultist hands (+3 AC, +3 Magic Defense, +2 Max MP).',
    modifiers: { ac: 3, magicDefense: 3, maxMp: 2 },
  },
  relic_t1_whisper_signet: {
    id: 'relic_t1_whisper_signet',
    name: 'Signet of Whispered Debts',
    slot: 'trinket',
    rarity: 'rare',
    tier: 1,
    unique: true,
    description: 'Unique ring earned from town intrigue (+8 Max HP, +2 Max MP, +1 Attack/Magic).',
    modifiers: { maxHp: 8, maxMp: 2, attackBonus: 1, magicBonus: 1 },
  },
  // Tier 2
  relic_t2_foundry_fang: {
    id: 'relic_t2_foundry_fang',
    name: 'Foundry-Forged Fang',
    slot: 'weapon',
    rarity: 'rare',
    tier: 2,
    unique: true,
    description: 'Unique volcanic rune-weapon with fierce balance (+3 Attack, +2 Magic, +4 Max HP).',
    range: 1,
    damageDice: { count: 2, sides: 8, flat: 5 },
    damageKind: 'physical',
    modifiers: { attackBonus: 3, magicBonus: 2, maxHp: 4 },
  },
  relic_t2_cinder_aegis: {
    id: 'relic_t2_cinder_aegis',
    name: 'Aegis of the Cinder Regent',
    slot: 'armor',
    rarity: 'rare',
    tier: 2,
    unique: true,
    description: 'Unique tempered mail resisting blade and flame (+5 AC, +3 Magic Defense, +8 Max HP).',
    modifiers: { ac: 5, magicDefense: 3, maxHp: 8 },
  },
  relic_t2_iron_compass: {
    id: 'relic_t2_iron_compass',
    name: 'Smuggler’s Blood Compass',
    slot: 'trinket',
    rarity: 'rare',
    tier: 2,
    unique: true,
    description: 'Unique compass pointing straight toward treasure (+12 Max HP, +1 Move, +1 AC).',
    modifiers: { maxHp: 12, moveRange: 1, ac: 1 },
  },
  // Tier 3
  relic_t3_glacial_reaver: {
    id: 'relic_t3_glacial_reaver',
    name: 'Frostbound Reaver',
    slot: 'weapon',
    rarity: 'mythic',
    tier: 3,
    unique: true,
    description: 'Unique glacial relic weapon channeling biting frost (+4 Attack, +3 Magic).',
    range: 1,
    damageDice: { count: 3, sides: 8, flat: 7 },
    damageKind: 'physical',
    modifiers: { attackBonus: 4, magicBonus: 3 },
  },
  relic_t3_rime_mantle: {
    id: 'relic_t3_rime_mantle',
    name: 'Archon’s Rime Mantle',
    slot: 'armor',
    rarity: 'mythic',
    tier: 3,
    unique: true,
    description: 'Unique crystalline vestments (+5 AC, +6 Magic Defense, +5 Max MP).',
    modifiers: { ac: 5, magicDefense: 6, maxMp: 5 },
  },
  relic_t3_eye_of_shards: {
    id: 'relic_t3_eye_of_shards',
    name: 'Eye of the Shattered Spire',
    slot: 'trinket',
    rarity: 'mythic',
    tier: 3,
    unique: true,
    description: 'Unique pendant pulsing with ancient lore (+18 Max HP, +5 Max MP, +2 Skill).',
    modifiers: { maxHp: 18, maxMp: 5, skillCheckBonus: 2 },
  },
  // Tier 4
  relic_t4_eclipse_blade: {
    id: 'relic_t4_eclipse_blade',
    name: 'Eclipse Sovereign’s Brand',
    slot: 'weapon',
    rarity: 'mythic',
    tier: 4,
    unique: true,
    description: 'Apex campaign relic forged from starlit ruin (+5 Attack, +4 Magic, +10 Max HP).',
    range: 1,
    damageDice: { count: 4, sides: 10, flat: 10 },
    damageKind: 'physical',
    modifiers: { attackBonus: 5, magicBonus: 4, maxHp: 10 },
  },
  relic_t4_starforged_plate: {
    id: 'relic_t4_starforged_plate',
    name: 'Starforged Covenant Mail',
    slot: 'armor',
    rarity: 'mythic',
    tier: 4,
    unique: true,
    description: 'Apex relic armor uniting steel and ward (+8 AC, +7 Magic Defense, +16 Max HP).',
    modifiers: { ac: 8, magicDefense: 7, maxHp: 16 },
  },
  relic_t4_crown_of_runes: {
    id: 'relic_t4_crown_of_runes',
    name: 'Crown of the Rune Masters',
    slot: 'trinket',
    rarity: 'mythic',
    tier: 4,
    unique: true,
    description: 'Supreme trophy of legends (+24 Max HP, +8 Max MP, +2 AC, +2 Magic Defense).',
    modifiers: { maxHp: 24, maxMp: 8, ac: 2, magicDefense: 2 },
  },
};

export const STORY_DILEMMA_TEMPLATES: ReadonlyArray<RoomDilemma> = [
  {
    id: 'dilemma_chained_spirit',
    title: 'The Chained Sentinel',
    prompt: 'A translucent knight kneels inside a cracked rune circle, begging to be freed—while a ledger at his feet promises heavy coin to leave him bound.',
    choices: [
      {
        id: 'free_spirit',
        label: 'Free the Spirit',
        summary: 'Lose no coin, gain a healing blessing (+25% HP & MP).',
        effectTag: 'heal',
      },
      {
        id: 'siphon_seal',
        label: 'Siphon the Seal',
        summary: 'Claim cursed gold (+35g/tier), anger the Nemesis (+1 trail).',
        effectTag: 'nemesis_anger',
      },
      {
        id: 'read_ledger',
        label: 'Study the Ledger',
        summary: 'Uncover a Nemesis clue (+1 trail) and restore +10% MP.',
        effectTag: 'clue',
      },
    ],
  },
  {
    id: 'dilemma_whispering_fountain',
    title: 'The Crimson Basin',
    prompt: 'Dark water mirrors your worst fears. Drinking may mend wounds, tossing gold may buy favor, or smashing the rim exposes hidden carvings.',
    choices: [
      {
        id: 'drink_water',
        label: 'Share the Draft',
        summary: 'Party boon: +15% HP & MP to every hero.',
        effectTag: 'boon',
      },
      {
        id: 'pry_carvings',
        label: 'Crack the Rim',
        summary: 'Take a small trap nick for bonus treasure (+30g/tier).',
        effectTag: 'risk_trap',
      },
      {
        id: 'trace_reflection',
        label: 'Trace the Runes',
        summary: 'Reveal a hidden Nemesis trail clue (+1 trail).',
        effectTag: 'clue',
      },
    ],
  },
  {
    id: 'dilemma_captured_scout',
    title: 'The Defector’s Plea',
    prompt: 'A wounded enemy scout offers safe passage secrets in exchange for mercy and his stolen purse.',
    choices: [
      {
        id: 'spare_scout',
        label: 'Spare & Question',
        summary: 'Learn a Nemesis clue (+1 trail) and gain +10% MP.',
        effectTag: 'clue',
      },
      {
        id: 'take_satchel',
        label: 'Claim the Satchel',
        summary: 'Gain +25g/tier each from the scout’s bounty purse.',
        effectTag: 'gold',
      },
      {
        id: 'send_warning',
        label: 'Send a Warning',
        summary: 'Provoke the Nemesis (+1 trail, +35g/tier war-chest).',
        effectTag: 'nemesis_anger',
      },
    ],
  },
  {
    id: 'dilemma_forgotten_shrine',
    title: 'The Broken Wardstone',
    prompt: 'An altar hums with half the energy needed to shield the town. You can mend it now or harvest its core for the road.',
    choices: [
      {
        id: 'mend_altar',
        label: 'Mend the Ward',
        summary: 'Restorative light washes over all heroes (+25% HP & MP).',
        effectTag: 'heal',
      },
      {
        id: 'harvest_core',
        label: 'Harvest the Core',
        summary: 'Risk a spark nick to pocket +30g/tier worth of shards.',
        effectTag: 'risk_trap',
      },
      {
        id: 'record_glyphs',
        label: 'Copy the Glyphs',
        summary: 'Trace who broke the ward (+1 Nemesis trail clue).',
        effectTag: 'clue',
      },
    ],
  },
  {
    id: 'dilemma_merchant_lockbox',
    title: 'The Guild Lockbox',
    prompt: 'A seal bearing the town guild’s crest lies beside skeletal fingers. Return its vows or split the gold inside?',
    choices: [
      {
        id: 'split_gold',
        label: 'Split the Gold',
        summary: 'Every hero pockets +25g/tier immediately.',
        effectTag: 'gold',
      },
      {
        id: 'honor_crest',
        label: 'Honor the Crest',
        summary: 'The guild’s blessing grants +15% HP & MP.',
        effectTag: 'boon',
      },
    ],
  },
  {
    id: 'dilemma_burning_tome',
    title: 'The Smoldering Grimoire',
    prompt: 'Pages curl inside a violet flame, holding half-burned names of traitors in town and a rich buyer’s cipher.',
    choices: [
      {
        id: 'save_names',
        label: 'Save the Names',
        summary: 'Uncover a Nemesis clue (+1 trail) and +10% MP.',
        effectTag: 'clue',
      },
      {
        id: 'rip_cipher',
        label: 'Take the Cipher',
        summary: 'Enrage the Nemesis (+1 trail, +35g/tier ransom).',
        effectTag: 'nemesis_anger',
      },
    ],
  },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createInitialNemesis(
  tier: 1 | 2 | 3 | 4,
  seed: string,
  arcNumber = 1,
  defeatedCount = 0,
): CampaignNemesis {
  const pool = NEMESIS_TEMPLATES.filter((t) => t.tier === tier);
  const idx = pool.length > 0 ? hashSeed(`${seed}:nemesis:${arcNumber}`) % pool.length : 0;
  const tmpl = pool[idx] ?? NEMESIS_TEMPLATES[Math.min(tier - 1, NEMESIS_TEMPLATES.length - 1)]!;
  return {
    id: `${tmpl.id}_arc${arcNumber}`,
    name: tmpl.name,
    title: tmpl.title,
    motive: tmpl.motive,
    scheme: tmpl.scheme,
    biomeId: tmpl.biomeId,
    tier,
    trailProgress: 0,
    trailThreshold: tmpl.trailThreshold,
    arcNumber,
    defeatedCount,
  };
}

export function pickUniqueRelicForTier(
  tier: 1 | 2 | 3 | 4,
  seed: string,
  excludeIds: string[] = [],
  customName?: string,
): UniqueRelicReward {
  const allTier = Object.values(UNIQUE_RELIC_EQUIPMENT_DEFS).filter((r) => r.tier === tier);
  const available = allTier.filter((r) => !excludeIds.includes(r.id));
  const pool = available.length > 0 ? available : allTier;
  const picked = pool[hashSeed(`${seed}:relic:${tier}`) % pool.length] ?? Object.values(UNIQUE_RELIC_EQUIPMENT_DEFS)[0]!;
  return {
    equipmentId: picked.id,
    name: customName?.trim() || picked.name,
    description: picked.description,
    slot: picked.slot,
    rarity: picked.rarity,
    tier: picked.tier,
  };
}

export function ensureStoryState(
  party: PartyDoc,
  tier: 1 | 2 | 3 | 4,
): CampaignStoryState {
  if (!party.storyState) {
    party.storyState = {
      nemesis: createInitialNemesis(tier, party.id || party.name || 'runemasters'),
      activeClues: [],
      decisions: [],
      chronicle: [],
      unlockedRelics: [],
      specialQuests: [],
    };
  }
  const s = party.storyState;
  if (!s.nemesis) {
    s.nemesis = createInitialNemesis(tier, party.id || party.name || 'runemasters');
  }
  s.activeClues = Array.isArray(s.activeClues) ? s.activeClues : [];
  s.decisions = Array.isArray(s.decisions) ? s.decisions : [];
  s.chronicle = Array.isArray(s.chronicle) ? s.chronicle : [];
  s.unlockedRelics = Array.isArray(s.unlockedRelics) ? s.unlockedRelics : [];
  s.specialQuests = Array.isArray(s.specialQuests) ? s.specialQuests : [];
  return s;
}
