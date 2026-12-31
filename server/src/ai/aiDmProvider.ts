import type {
  AiDmResponse,
  BiomeId,
  CharacterDoc,
  ClassId,
  Difficulty,
  DilemmaChoice,
  DungeonRoom,
  ExplorationActionInput,
  RaceId,
  SkillCheckRollResult,
  TownNpcAttitude,
  TownNpcOutcome,
} from '@dungeon/shared';

export interface OriginStoryInput {
  partyName: string;
  dungeonTitle: string;
  arrivingAtTown?: boolean;
  questObjective?: string;
  dungeonLore?: string;
  partyBond?: string;
  partyHook?: string;
  nemesisSummary?: string;
  difficulty: Difficulty;
  characters: Array<
    Pick<CharacterDoc, 'name' | 'raceId' | 'classId'> & {
      loreTrait?: string;
      loreHook?: string;
    }
  >;
}

export interface DungeonBlueprintInput {
  partyName: string;
  difficulty: Difficulty;
  durationMinutes: number;
  storySummary?: string;
  selectedQuestHook?: string;
  activeClues?: string[];
  isNemesisShowdown?: boolean;
  characters: Array<Pick<CharacterDoc, 'name' | 'raceId' | 'classId'>>;
  rooms: Array<{
    id: string;
    roomType: DungeonRoom['roomType'];
    gridX?: number;
    gridY?: number;
    neighbors?: Array<{ direction: string; targetRoomId: string }>;
    trapName?: string;
    monsterIds: string[];
    props: Array<{ id: string; kind: string; label: string }>;
  }>;
}

export interface DungeonBlueprintResult {
  title: string;
  storyline: string;
  questObjective: string;
  dungeonLore: string;
  rooms: Array<{
    id: string;
    name: string;
    transitionStory?: string;
    description: string;
    storyBeat?: string;
    trapDescription?: string;
    dilemma?: {
      title: string;
      prompt: string;
      choices: DilemmaChoice[];
    };
    propDescriptions?: Record<string, string>;
  }>;
}

export interface PortraitInput {
  name: string;
  raceId: RaceId;
  classId: ClassId;
  appearance: string;
}

export interface PortraitResult {
  portraitDataUrl: string;
  isFallback: boolean;
  reason?: string;
}

export interface ExplorationPromptInput {
  room: DungeonRoom;
  difficulty: Difficulty;
  bossSteeringActive: boolean;
  storySummary?: string;
  lead: ExplorationActionInput;
  reactor?: ExplorationActionInput | null;
  characters: Array<Pick<CharacterDoc, 'id' | 'name' | 'raceId' | 'classId' | 'currentHp' | 'maxHp'>>;
  recentLog: string[];
  resolvedSkillCheck?: SkillCheckRollResult;
}

export interface TownNpcPromptInput {
  npc: {
    name: string;
    role: string;
    personality: string;
    exchangesUsed: number;
  };
  partyName: string;
  tier: 1 | 2 | 3 | 4;
  storySummary?: string;
  brawlUsed: boolean;
  quests: Array<{ id: string; title: string; biomeId: BiomeId }>;
  lead: {
    characterName: string;
    text: string;
    attitude?: TownNpcAttitude;
  };
  reactor?: {
    characterName: string;
    text: string;
  } | null;
}

export interface TownNpcResponse {
  reply: string;
  outcome: TownNpcOutcome;
  clueText?: string;
  targetQuestId?: string;
  advancesNemesis?: boolean;
  questTitle?: string;
  questHook?: string;
  biomeId?: BiomeId;
  relicName?: string;
  brawlReason?: string;
}

export interface TtsAudioResult {
  audioBase64: string;
  mimeType: string;
}

export interface RecapInput {
  partyName: string;
  dungeonTitle?: string | null;
  currentRoomName?: string | null;
  status: string;
  storySummary?: string;
  campaignLog: string[];
  recentLog: string[];
  characters: Array<{
    name: string;
    level: number;
    classId: string;
    currentHp: number;
    maxHp: number;
  }>;
}

export interface AiHealthInfo {
  llm: string;
  llmFallback: string;
  tts: string;
  stt: string;
  sttFallback: string;
  aiNodeConfigured: boolean;
  aiNodeReachable?: boolean;
}

export interface AiDmProvider {
  generateOriginStory(input: OriginStoryInput): Promise<string>;
  generateRecap(input: RecapInput): Promise<string>;
  generateDungeonBlueprint(input: DungeonBlueprintInput): Promise<DungeonBlueprintResult | null>;
  generateCharacterPortrait(input: PortraitInput): Promise<PortraitResult>;
  resolveExploration(input: ExplorationPromptInput): Promise<AiDmResponse>;
  resolveTownNpc(input: TownNpcPromptInput): Promise<TownNpcResponse>;
  transcribeAudio(audioBase64: string, mimeType: string): Promise<string>;
  synthesizeSpeech(text: string): Promise<TtsAudioResult>;
  getHealthInfo?(): Promise<AiHealthInfo>;
}

export function buildFallbackTownNpcResponse(input: TownNpcPromptInput): TownNpcResponse {
  const attitude = input.lead.attitude ?? 'rumors';
  const reactClause = input.reactor
    ? ` ${input.reactor.characterName} chimes in right behind them.`
    : '';
  const targetQuest = input.quests[0];

  if (attitude === 'provoke' && !input.brawlUsed) {
    return {
      reply: `${input.npc.name} slams a heavy tankard down! "Wrong table, hero—let's settle this with knuckles!"${reactClause}`,
      outcome: 'brawl',
      brawlReason: `${input.lead.characterName} provoked ${input.npc.name} inside the Crimson Hearth!`,
    };
  }

  if (attitude === 'bribe' || attitude === 'press') {
    const biomes: BiomeId[] = ['lava_vault', 'frozen_sanctum', 'mossy_ruins', 'astral_spire', 'sunken_crypt'];
    const biomeId = biomes[input.npc.exchangesUsed % biomes.length] ?? 'lava_vault';
    return {
      reply: `${input.npc.name} lowers their voice and slides a sealed parchment toward ${input.lead.characterName}. "There's a hidden vault nobody's survived—bring back its relic and it's yours."${reactClause}`,
      outcome: 'quest',
      questTitle: `The ${input.npc.role.split(' ')[0] ?? 'Secret'}'s Contract`,
      questHook: `Tipped off by ${input.npc.name}: a dangerous vault hides a coveted relic tied to your campaign.`,
      biomeId,
    };
  }

  if (attitude === 'rumors' || attitude === 'drink' || input.brawlUsed) {
    return {
      reply: `${input.npc.name} taps the table softly. "Word on the road says your nemesis has been paying smugglers for old rune keys—watch the side chambers."${reactClause}`,
      outcome: 'clue',
      clueText: `${input.npc.name}'s whisper: scouts linked ${targetQuest ? targetQuest.title : 'the next vault'} directly to your Nemesis's scheme.`,
      targetQuestId: targetQuest?.id,
      advancesNemesis: true,
    };
  }

  return {
    reply: `${input.npc.name} nods thoughtfully over the lantern light. "Keep your blades sharp—the border isn't getting any quieter."${reactClause}`,
    outcome: 'none',
  };
}

export function buildFallbackRecap(input: RecapInput): string {
  const heroes = input.characters
    .map((c) => `${c.name} (Lv ${c.level})`)
    .join(', ');
  const lastCampaign = input.campaignLog[input.campaignLog.length - 1];
  const where =
    input.status === 'town'
      ? 'resting inside the Town Hub'
      : input.dungeonTitle
        ? `deep inside ${input.dungeonTitle}${input.currentRoomName ? ` (${input.currentRoomName})` : ''}`
        : 'ready for their next delve';
  const prev = lastCampaign ? ` After ${lastCampaign},` : '';
  return `Previously on Rune Masters...${prev} ${input.partyName} (${heroes}) gathers ${where}. Draw your runes and resume the quest!`;
}

export function buildFallbackNarration(input: ExplorationPromptInput): AiDmResponse {
  const actor = input.lead.characterName;
  const actionText = input.lead.text.trim();
  const actionSnippet =
    actionText.length > 0 && !actionText.startsWith('(')
      ? ` ("${actionText.slice(0, 80)}")`
      : '';
  const reactClause = input.reactor
    ? ` while ${input.reactor.characterName} jumps in to react`
    : '';
  const bossHint = input.bossSteeringActive
    ? ' A heavy tremor shakes the crypt ahead—the boss chamber lies beyond the next door.'
    : '';
  return {
    narration: `${actor} attempts an action${actionSnippet} inside ${input.room.name}${reactClause}, but the DM's voice flickers before answering—try again or press onward.${bossHint}`,
    effects: [],
  };
}

export function buildFallbackOriginStory(input: OriginStoryInput): string {
  const roster = input.characters
    .map((c) => `${c.name} the ${c.raceId.replace('_', '-')} ${c.classId.replace('_', ' ')}`)
    .join(', ');
  if (input.arrivingAtTown) {
    const threat = input.nemesisSummary ? ` Rumors warn of ${input.nemesisSummary}.` : '';
    const goal = input.questObjective
      ? ` ${input.questObjective}`
      : ' Stock up at the Market, question the Tavern locals for clues and special contracts, and choose your first quest on the Quest Board.';
    return `Bound by blood-red runes and a desperate plea, ${roster} formed ${input.partyName} as dusk settles over the Crimson Hearth.${threat}${goal}`;
  }
  const mission = input.questObjective ? ` Your mission: ${input.questObjective}` : '';
  const lore = input.dungeonLore ? ` ${input.dungeonLore}` : '';
  return `Bound by blood-red runes and a desperate plea, ${roster} formed ${input.partyName} at dusk.${lore}${mission} Now the iron gates of ${input.dungeonTitle} groan open—step inside!`;
}

const PORTRAIT_CLASS_ACCENT: Record<ClassId, string> = {
  fighter: '#4f86d6',
  berserker: '#d92638',
  paladin: '#f0c14b',
  rogue: '#38a169',
  ranger: '#5fa845',
  wizard: '#805ad5',
  white_wizard: '#e2e8f0',
};

function pickColorFromAppearance(text: string, fallback: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('blue') || lower.includes('azure') || lower.includes('ice')) return '#3b82f6';
  if (lower.includes('green') || lower.includes('emerald') || lower.includes('forest')) return '#22c55e';
  if (lower.includes('gold') || lower.includes('yellow') || lower.includes('blonde')) return '#eab308';
  if (lower.includes('purple') || lower.includes('violet') || lower.includes('shadow')) return '#a855f7';
  if (lower.includes('silver') || lower.includes('white') || lower.includes('gray')) return '#cbd5e1';
  if (lower.includes('orange') || lower.includes('fire') || lower.includes('copper')) return '#f97316';
  if (lower.includes('red') || lower.includes('crimson') || lower.includes('blood')) return '#dc2626';
  if (lower.includes('black') || lower.includes('obsidian') || lower.includes('dark')) return '#334155';
  return fallback;
}

/**
 * Stylized SVG fallback portrait that visibly reacts to the player's appearance text
 * (colors, beard, hood, scar, glowing eyes) so fallback/mock mode never looks identical.
 */
export function buildFallbackPortraitSvg(input: PortraitInput): string {
  const look = input.appearance.toLowerCase();
  const baseAccent = PORTRAIT_CLASS_ACCENT[input.classId] ?? '#c81124';
  const cloakColor = pickColorFromAppearance(look, baseAccent);
  const hasBeard = look.includes('beard');
  const hasHood = look.includes('hood') || look.includes('cloak');
  const hasScar = look.includes('scar');
  const hasGlow = look.includes('glow') || look.includes('fire') || look.includes('ice') || look.includes('rune');
  const initial = (input.name.trim()[0] ?? 'R').toUpperCase().replace(/[^A-Z0-9]/g, 'R');
  const classLabel = input.classId.replace('_', ' ').toUpperCase();
  const raceLabel = input.raceId.replace('_', ' ').toUpperCase();
  const eyeColor = hasGlow ? '#ffea66' : '#f8fafc';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
    <defs>
      <radialGradient id="bg" cx="50%" cy="38%" r="72%">
        <stop offset="0%" stop-color="${cloakColor}" stop-opacity="0.62"/>
        <stop offset="100%" stop-color="#11080e"/>
      </radialGradient>
    </defs>
    <rect width="256" height="256" fill="url(#bg)"/>
    <rect x="8" y="8" width="240" height="240" rx="22" fill="none" stroke="#c81124" stroke-width="5"/>
    ${hasHood ? `<path d="M58 145 Q128 18 198 145 Z" fill="${cloakColor}" opacity="0.92"/>` : ''}
    <circle cx="128" cy="108" r="52" fill="#23141c" stroke="${cloakColor}" stroke-width="4"/>
    <circle cx="108" cy="98" r="5" fill="${eyeColor}"/>
    <circle cx="148" cy="98" r="5" fill="${eyeColor}"/>
    ${hasScar ? `<path d="M100 84 L116 116" stroke="#ff4d5e" stroke-width="4" stroke-linecap="round"/>` : ''}
    ${hasBeard ? `<path d="M84 122 Q128 180 172 122 Q156 150 128 156 Q100 150 84 122 Z" fill="#d4d4d8" opacity="0.9"/>` : ''}
    <path d="M50 236 C56 174, 200 174, 206 236 Z" fill="${cloakColor}" opacity="0.9"/>
    <text x="128" y="138" text-anchor="middle" fill="#fff2f4" font-family="sans-serif" font-size="34" font-weight="900" opacity="0.7">${initial}</text>
    <text x="128" y="214" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="14" font-weight="800" letter-spacing="2">${raceLabel}</text>
    <text x="128" y="234" text-anchor="middle" fill="#ffd6dc" font-family="sans-serif" font-size="13" font-weight="700" letter-spacing="1.5">${classLabel}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}
