import type { AbilityDef } from '../types/schema.js';

export interface RuneGlyphDef {
  id: string;
  color: string;
  glowColor: string;
  lines: Array<[number, number, number, number]>;
  circles?: Array<[number, number, number]>;
  polygon?: Array<[number, number]>;
}

export type RuneBonusChipTone =
  | 'cost'
  | 'damage'
  | 'magic'
  | 'heal'
  | 'buff'
  | 'range'
  | 'trade';

export interface RuneBonusChip {
  tone: RuneBonusChipTone;
  label: string;
}

const F_RED = { color: '#e05252', glowColor: 'rgba(224, 82, 82, 0.7)' };
const B_ORG = { color: '#ff6b35', glowColor: 'rgba(255, 107, 53, 0.75)' };
const P_GLD = { color: '#f5c451', glowColor: 'rgba(245, 196, 81, 0.75)' };
const R_VIO = { color: '#a875ff', glowColor: 'rgba(168, 117, 255, 0.75)' };
const G_EMR = { color: '#46c88a', glowColor: 'rgba(70, 200, 138, 0.75)' };
const W_ARC = { color: '#4fa3f7', glowColor: 'rgba(79, 163, 247, 0.75)' };
const W_FIR = { color: '#ff7a3d', glowColor: 'rgba(255, 122, 61, 0.8)' };
const W_ICE = { color: '#7ad7ff', glowColor: 'rgba(122, 215, 255, 0.8)' };
const WW_PRL = { color: '#fff1b8', glowColor: 'rgba(255, 241, 184, 0.8)' };
const AID_GRN = { color: '#5ce0a0', glowColor: 'rgba(92, 224, 160, 0.75)' };

/**
 * Strictly unique geometric Rune sigils in normalized 0..100 coordinates for all 61 abilities
 * (universal First Aid Rune + every ability across all 7 classes).
 */
export const RUNE_GLYPHS: Record<string, RuneGlyphDef> = {
  // ---- Universal ----
  first_aid: {
    id: 'first_aid',
    ...AID_GRN,
    lines: [
      [50, 18, 50, 82],
      [18, 50, 82, 50],
      [36, 36, 64, 64],
    ],
    circles: [[50, 50, 28]],
  },

  // ---- Fighter (9) ----
  guardian_intercept: {
    id: 'guardian_intercept',
    ...F_RED,
    lines: [
      [50, 14, 50, 86],
      [26, 36, 74, 36],
    ],
    polygon: [
      [22, 20],
      [78, 20],
      [74, 58],
      [50, 88],
      [26, 58],
    ],
  },
  charge_strike: {
    id: 'charge_strike',
    ...F_RED,
    lines: [
      [14, 50, 84, 50],
      [56, 20, 86, 50],
      [56, 80, 86, 50],
      [34, 28, 54, 50],
      [34, 72, 54, 50],
    ],
  },
  shield_crush: {
    id: 'shield_crush',
    ...F_RED,
    lines: [
      [26, 24, 74, 24],
      [26, 24, 50, 84],
      [74, 24, 50, 84],
      [18, 54, 82, 54],
      [50, 12, 50, 38],
    ],
  },
  sweeping_strike: {
    id: 'sweeping_strike',
    ...F_RED,
    lines: [
      [18, 70, 50, 18],
      [50, 18, 82, 70],
      [16, 46, 84, 34],
      [30, 80, 70, 80],
    ],
  },
  rallying_cry: {
    id: 'rallying_cry',
    ...F_RED,
    lines: [
      [28, 16, 28, 86],
      [28, 18, 80, 34],
      [80, 34, 28, 50],
      [42, 62, 74, 62],
      [58, 48, 58, 78],
    ],
  },
  titan_cleave: {
    id: 'titan_cleave',
    ...F_RED,
    lines: [
      [16, 22, 84, 22],
      [50, 22, 50, 88],
      [16, 52, 84, 52],
      [28, 36, 72, 76],
    ],
  },
  iron_citadel: {
    id: 'iron_citadel',
    ...F_RED,
    lines: [
      [20, 30, 20, 82],
      [80, 30, 80, 82],
      [20, 82, 80, 82],
      [20, 30, 36, 30],
      [36, 30, 36, 44],
      [36, 44, 64, 44],
      [64, 44, 64, 30],
      [64, 30, 80, 30],
      [50, 56, 50, 82],
    ],
  },
  warlord_breaker: {
    id: 'warlord_breaker',
    ...F_RED,
    lines: [
      [50, 12, 82, 50],
      [82, 50, 50, 88],
      [50, 88, 18, 50],
      [18, 50, 50, 12],
      [28, 28, 72, 72],
      [72, 28, 28, 72],
    ],
  },
  ult_unbreakable_crown: {
    id: 'ult_unbreakable_crown',
    ...F_RED,
    lines: [
      [16, 74, 26, 24],
      [26, 24, 50, 48],
      [50, 48, 50, 14],
      [50, 14, 50, 48],
      [50, 48, 74, 24],
      [74, 24, 84, 74],
      [16, 74, 84, 74],
      [26, 86, 74, 86],
    ],
    circles: [[50, 62, 10]],
  },

  // ---- Berserker (9) ----
  reckless_rage: {
    id: 'reckless_rage',
    ...B_ORG,
    lines: [
      [50, 14, 32, 46],
      [32, 46, 62, 46],
      [62, 46, 44, 86],
      [22, 22, 40, 34],
      [78, 22, 60, 34],
    ],
  },
  leap_cleave: {
    id: 'leap_cleave',
    ...B_ORG,
    lines: [
      [16, 78, 50, 16],
      [50, 16, 84, 78],
      [30, 56, 70, 56],
      [50, 40, 50, 88],
    ],
  },
  heavy_swing: {
    id: 'heavy_swing',
    ...B_ORG,
    lines: [
      [22, 18, 78, 82],
      [56, 16, 84, 44],
      [16, 56, 44, 84],
      [50, 26, 50, 74],
    ],
  },
  blood_frenzy: {
    id: 'blood_frenzy',
    ...B_ORG,
    lines: [
      [50, 12, 76, 54],
      [76, 54, 50, 86],
      [50, 86, 24, 54],
      [24, 54, 50, 12],
      [50, 28, 50, 72],
    ],
    circles: [[50, 54, 14]],
  },
  cleave_storm: {
    id: 'cleave_storm',
    ...B_ORG,
    lines: [
      [50, 14, 50, 86],
      [14, 50, 86, 50],
      [22, 22, 78, 78],
      [78, 22, 22, 78],
    ],
    circles: [[50, 50, 22]],
  },
  savage_leap: {
    id: 'savage_leap',
    ...B_ORG,
    lines: [
      [18, 82, 34, 34],
      [34, 34, 50, 60],
      [50, 60, 66, 20],
      [66, 20, 82, 76],
      [16, 82, 84, 82],
    ],
  },
  seismic_roar: {
    id: 'seismic_roar',
    ...B_ORG,
    lines: [
      [18, 62, 38, 42],
      [38, 42, 50, 72],
      [50, 72, 66, 36],
      [66, 36, 84, 62],
      [14, 82, 86, 82],
      [50, 14, 50, 34],
    ],
    circles: [[50, 22, 8]],
  },
  blood_tempest: {
    id: 'blood_tempest',
    ...B_ORG,
    lines: [
      [20, 18, 80, 18],
      [80, 18, 24, 50],
      [24, 50, 76, 82],
      [20, 82, 80, 82],
      [50, 18, 50, 82],
    ],
  },
  ult_world_sunder: {
    id: 'ult_world_sunder',
    ...B_ORG,
    lines: [
      [14, 30, 86, 30],
      [14, 70, 86, 70],
      [50, 10, 36, 48],
      [36, 48, 64, 52],
      [64, 52, 50, 90],
      [22, 16, 78, 84],
    ],
    circles: [[50, 50, 32]],
  },

  // ---- Paladin (9) ----
  vanguard_lunge: {
    id: 'vanguard_lunge',
    ...P_GLD,
    lines: [
      [50, 12, 50, 88],
      [22, 42, 50, 14],
      [78, 42, 50, 14],
      [26, 62, 74, 62],
      [36, 78, 64, 78],
    ],
  },
  divine_smite: {
    id: 'divine_smite',
    ...P_GLD,
    lines: [
      [50, 10, 50, 90],
      [24, 36, 76, 36],
      [34, 18, 66, 54],
      [66, 18, 34, 54],
    ],
  },
  shield_bash: {
    id: 'shield_bash',
    ...P_GLD,
    lines: [
      [24, 24, 76, 24],
      [24, 24, 24, 56],
      [76, 24, 76, 56],
      [24, 56, 50, 84],
      [76, 56, 50, 84],
      [50, 24, 50, 84],
    ],
  },
  lay_on_hands: {
    id: 'lay_on_hands',
    ...P_GLD,
    lines: [
      [50, 22, 50, 78],
      [22, 50, 78, 50],
    ],
    polygon: [
      [50, 12],
      [88, 50],
      [50, 88],
      [12, 50],
    ],
  },
  consecrated_ground: {
    id: 'consecrated_ground',
    ...P_GLD,
    lines: [
      [50, 16, 50, 84],
      [16, 50, 84, 50],
    ],
    circles: [
      [50, 50, 34],
      [50, 50, 16],
    ],
  },
  radiant_verdict: {
    id: 'radiant_verdict',
    ...P_GLD,
    lines: [
      [50, 14, 50, 86],
      [20, 32, 80, 32],
      [20, 32, 20, 52],
      [80, 32, 80, 52],
      [34, 86, 66, 86],
      [38, 32, 50, 62],
      [62, 32, 50, 62],
    ],
  },
  divine_renewal: {
    id: 'divine_renewal',
    ...P_GLD,
    lines: [
      [50, 16, 70, 50],
      [70, 50, 50, 84],
      [50, 84, 30, 50],
      [30, 50, 50, 16],
      [16, 50, 84, 50],
    ],
    circles: [[50, 50, 34]],
  },
  dawn_judgment: {
    id: 'dawn_judgment',
    ...P_GLD,
    lines: [
      [14, 68, 86, 68],
      [50, 14, 50, 68],
      [24, 36, 50, 68],
      [76, 36, 50, 68],
      [28, 82, 72, 82],
    ],
    circles: [[50, 68, 22]],
  },
  ult_solar_aegis: {
    id: 'ult_solar_aegis',
    ...P_GLD,
    lines: [
      [50, 8, 50, 92],
      [8, 50, 92, 50],
      [20, 20, 80, 80],
      [80, 20, 20, 80],
    ],
    polygon: [
      [50, 22],
      [78, 50],
      [50, 78],
      [22, 50],
    ],
    circles: [[50, 50, 36]],
  },

  // ---- Rogue (9) ----
  shadow_blink: {
    id: 'shadow_blink',
    ...R_VIO,
    lines: [
      [16, 80, 44, 50],
      [56, 50, 84, 20],
      [34, 24, 66, 76],
      [66, 20, 84, 20],
      [84, 20, 84, 38],
    ],
  },
  backstab: {
    id: 'backstab',
    ...R_VIO,
    lines: [
      [50, 12, 62, 62],
      [50, 12, 38, 62],
      [38, 62, 62, 62],
      [30, 62, 70, 62],
      [50, 62, 50, 88],
    ],
  },
  throwing_blade: {
    id: 'throwing_blade',
    ...R_VIO,
    lines: [
      [16, 50, 86, 50],
      [58, 34, 86, 50],
      [58, 66, 86, 50],
      [24, 32, 40, 50],
      [24, 68, 40, 50],
    ],
  },
  shadow_step: {
    id: 'shadow_step',
    ...R_VIO,
    lines: [
      [20, 24, 52, 50],
      [52, 50, 20, 76],
      [48, 24, 80, 50],
      [80, 50, 48, 76],
    ],
    circles: [[50, 50, 36]],
  },
  venom_flurry: {
    id: 'venom_flurry',
    ...R_VIO,
    lines: [
      [22, 18, 78, 82],
      [78, 18, 22, 82],
      [50, 12, 50, 36],
      [50, 64, 50, 88],
    ],
    circles: [[50, 50, 10]],
  },
  phantom_blade: {
    id: 'phantom_blade',
    ...R_VIO,
    lines: [
      [24, 78, 76, 22],
      [52, 18, 78, 20],
      [78, 20, 80, 46],
      [16, 56, 44, 84],
      [26, 28, 44, 46],
    ],
  },
  nightfall_strike: {
    id: 'nightfall_strike',
    ...R_VIO,
    lines: [
      [50, 14, 50, 86],
      [22, 30, 50, 56],
      [78, 30, 50, 56],
    ],
    circles: [
      [50, 34, 20],
      [58, 30, 14],
    ],
  },
  blade_dance: {
    id: 'blade_dance',
    ...R_VIO,
    lines: [
      [16, 26, 84, 50],
      [84, 50, 16, 74],
      [26, 16, 50, 84],
      [50, 84, 74, 16],
    ],
  },
  ult_void_execution: {
    id: 'ult_void_execution',
    ...R_VIO,
    lines: [
      [14, 50, 86, 50],
      [50, 14, 50, 86],
      [28, 20, 72, 80],
      [72, 20, 28, 80],
    ],
    polygon: [
      [50, 12],
      [82, 32],
      [82, 68],
      [50, 88],
      [18, 68],
      [18, 32],
    ],
  },

  // ---- Ranger (8) ----
  hunters_mark: {
    id: 'hunters_mark',
    ...G_EMR,
    lines: [
      [50, 10, 50, 34],
      [50, 66, 50, 90],
      [10, 50, 34, 50],
      [66, 50, 90, 50],
    ],
    circles: [
      [50, 50, 26],
      [50, 50, 6],
    ],
  },
  power_shot: {
    id: 'power_shot',
    ...G_EMR,
    lines: [
      [14, 86, 86, 14],
      [60, 14, 86, 14],
      [86, 14, 86, 40],
      [22, 58, 42, 78],
    ],
  },
  thorn_volley: {
    id: 'thorn_volley',
    ...G_EMR,
    lines: [
      [24, 16, 24, 78],
      [50, 24, 50, 86],
      [76, 16, 76, 78],
      [14, 62, 24, 78],
      [40, 70, 50, 86],
      [66, 62, 76, 78],
    ],
  },
  snipe_arrow: {
    id: 'snipe_arrow',
    ...G_EMR,
    lines: [
      [12, 50, 88, 50],
      [66, 30, 88, 50],
      [66, 70, 88, 50],
      [44, 24, 44, 76],
    ],
    circles: [[44, 50, 18]],
  },
  gale_barrage: {
    id: 'gale_barrage',
    ...G_EMR,
    lines: [
      [16, 26, 78, 26],
      [22, 50, 86, 50],
      [16, 74, 78, 74],
      [68, 16, 80, 26],
      [74, 40, 86, 50],
      [68, 64, 80, 74],
    ],
  },
  dragonpiercer: {
    id: 'dragonpiercer',
    ...G_EMR,
    lines: [
      [12, 84, 88, 16],
      [34, 16, 88, 16],
      [88, 16, 88, 70],
      [24, 34, 66, 76],
      [48, 50, 62, 22],
    ],
  },
  starfall_volley: {
    id: 'starfall_volley',
    ...G_EMR,
    lines: [
      [24, 14, 36, 84],
      [50, 10, 50, 88],
      [76, 14, 64, 84],
      [16, 42, 84, 42],
    ],
    circles: [[50, 80, 8]],
  },
  ult_horizon_shot: {
    id: 'ult_horizon_shot',
    ...G_EMR,
    lines: [
      [8, 50, 92, 50],
      [20, 32, 80, 32],
      [20, 68, 80, 68],
      [50, 14, 50, 86],
      [72, 34, 92, 50],
      [72, 66, 92, 50],
    ],
    circles: [[50, 50, 24]],
  },

  // ---- Wizard (8) ----
  blood_tap: {
    id: 'blood_tap',
    color: '#ff4f79',
    glowColor: 'rgba(255, 79, 121, 0.8)',
    lines: [
      [50, 14, 78, 60],
      [78, 60, 50, 86],
      [50, 86, 22, 60],
      [22, 60, 50, 14],
      [34, 58, 66, 58],
      [50, 42, 50, 74],
    ],
  },
  firebolt: {
    id: 'firebolt',
    ...W_FIR,
    lines: [
      [50, 12, 72, 54],
      [72, 54, 50, 88],
      [50, 88, 28, 54],
      [28, 54, 50, 12],
      [50, 26, 62, 60],
      [50, 26, 38, 60],
    ],
  },
  frost_shard: {
    id: 'frost_shard',
    ...W_ICE,
    lines: [
      [50, 10, 50, 90],
      [16, 30, 84, 70],
      [84, 30, 16, 70],
      [42, 22, 50, 10],
      [58, 22, 50, 10],
      [42, 78, 50, 90],
      [58, 78, 50, 90],
    ],
  },
  fireball: {
    id: 'fireball',
    ...W_FIR,
    lines: [
      [50, 10, 50, 30],
      [50, 70, 50, 90],
      [10, 50, 30, 50],
      [70, 50, 90, 50],
      [22, 22, 36, 36],
      [64, 64, 78, 78],
      [78, 22, 64, 36],
      [36, 64, 22, 78],
    ],
    circles: [[50, 50, 18]],
  },
  arc_lightning: {
    id: 'arc_lightning',
    ...W_ARC,
    lines: [
      [62, 10, 30, 48],
      [30, 48, 58, 48],
      [58, 48, 36, 90],
      [18, 24, 34, 24],
      [66, 74, 84, 74],
    ],
  },
  glacial_nova: {
    id: 'glacial_nova',
    ...W_ICE,
    lines: [
      [50, 12, 84, 50],
      [84, 50, 50, 88],
      [50, 88, 16, 50],
      [16, 50, 50, 12],
      [50, 26, 50, 74],
      [26, 50, 74, 50],
    ],
    circles: [[50, 50, 34]],
  },
  meteor_flare: {
    id: 'meteor_flare',
    ...W_FIR,
    lines: [
      [16, 14, 62, 60],
      [32, 10, 72, 50],
      [10, 32, 50, 72],
    ],
    circles: [
      [66, 66, 20],
      [66, 66, 8],
    ],
  },
  ult_arcane_cataclysm: {
    id: 'ult_arcane_cataclysm',
    ...W_ARC,
    lines: [
      [16, 16, 84, 84],
      [84, 16, 16, 84],
      [50, 8, 50, 92],
      [8, 50, 92, 50],
    ],
    circles: [
      [50, 50, 38],
      [50, 50, 22],
      [50, 50, 8],
    ],
  },

  // ---- White Wizard (8) ----
  twin_blessing: {
    id: 'twin_blessing',
    ...WW_PRL,
    lines: [
      [36, 22, 36, 78],
      [18, 50, 54, 50],
      [64, 22, 64, 78],
      [46, 50, 82, 50],
    ],
    circles: [
      [36, 50, 22],
      [64, 50, 22],
    ],
  },
  radiant_bolt: {
    id: 'radiant_bolt',
    ...WW_PRL,
    lines: [
      [50, 12, 60, 42],
      [60, 42, 88, 50],
      [88, 50, 60, 58],
      [60, 58, 50, 88],
      [50, 88, 40, 58],
      [40, 58, 12, 50],
      [12, 50, 40, 42],
      [40, 42, 50, 12],
    ],
  },
  battle_blessing: {
    id: 'battle_blessing',
    ...WW_PRL,
    lines: [
      [50, 14, 50, 86],
      [26, 38, 50, 14],
      [74, 38, 50, 14],
      [26, 62, 50, 38],
      [74, 62, 50, 38],
      [22, 82, 78, 82],
    ],
  },
  aegis_ward: {
    id: 'aegis_ward',
    ...WW_PRL,
    lines: [
      [50, 12, 82, 30],
      [82, 30, 82, 68],
      [82, 68, 50, 88],
      [50, 88, 18, 68],
      [18, 68, 18, 30],
      [18, 30, 50, 12],
      [50, 26, 50, 74],
      [28, 50, 72, 50],
    ],
  },
  sunbeam_lance: {
    id: 'sunbeam_lance',
    ...WW_PRL,
    lines: [
      [50, 8, 50, 92],
      [34, 24, 66, 24],
      [22, 50, 78, 50],
      [38, 76, 62, 76],
    ],
    circles: [[50, 50, 12]],
  },
  sanctuary_chorus: {
    id: 'sanctuary_chorus',
    ...WW_PRL,
    lines: [
      [24, 64, 50, 16],
      [50, 16, 76, 64],
      [24, 64, 76, 64],
      [50, 34, 50, 84],
      [32, 84, 68, 84],
    ],
    circles: [[50, 48, 34]],
  },
  astral_blessing: {
    id: 'astral_blessing',
    ...WW_PRL,
    lines: [
      [50, 12, 74, 80],
      [74, 80, 16, 38],
      [16, 38, 84, 38],
      [84, 38, 26, 80],
      [26, 80, 50, 12],
    ],
    circles: [[50, 50, 12]],
  },
  ult_miracle_light: {
    id: 'ult_miracle_light',
    ...WW_PRL,
    lines: [
      [50, 8, 50, 92],
      [8, 50, 92, 50],
      [22, 22, 78, 78],
      [78, 22, 22, 78],
      [34, 14, 66, 86],
      [66, 14, 34, 86],
    ],
    circles: [
      [50, 50, 26],
      [50, 50, 12],
    ],
  },
};

const FALLBACK_GLYPH: RuneGlyphDef = {
  id: 'default',
  ...W_ARC,
  lines: [
    [50, 16, 50, 84],
    [26, 38, 74, 38],
  ],
  circles: [[50, 50, 30]],
};

export function getRuneGlyph(abilityId: string): RuneGlyphDef {
  return RUNE_GLYPHS[abilityId] ?? FALLBACK_GLYPH;
}

/** Canonical geometric fingerprint used to guarantee every skill owns a distinct Rune sigil. */
export function getRuneGlyphSignature(glyph: RuneGlyphDef): string {
  const lines = glyph.lines.map((l) => l.join(',')).sort().join('|');
  const circles = (glyph.circles ?? []).map((c) => c.join(',')).sort().join('|');
  const poly = (glyph.polygon ?? []).map((p) => p.join(',')).join(',');
  return `L:${lines};C:${circles};P:${poly}`;
}

function formatDiceInline(d: { count: number; sides: number; flat?: number }): string {
  const flat = d.flat ?? 0;
  if (flat > 0) return `${d.count}d${d.sides}+${flat}`;
  if (flat < 0) return `${d.count}d${d.sides}${flat}`;
  return `${d.count}d${d.sides}`;
}

/** Builds structured mechanical bonus chips shown on every Rune button and character sheet. */
export function formatAbilityBonusChips(
  ability: AbilityDef,
  signatureRank = 0,
): RuneBonusChip[] {
  const chips: RuneBonusChip[] = [];

  if (ability.hpCost && ability.grantsMp) {
    const hpCost = signatureRank >= 1 && ability.id === 'blood_tap' ? 4 : ability.hpCost;
    const mpGain = signatureRank >= 1 && ability.id === 'blood_tap' ? 5 : ability.grantsMp;
    chips.push({ tone: 'trade', label: `-${hpCost} HP → +${mpGain} MP (Free)` });
  } else {
    chips.push({ tone: 'cost', label: `${ability.mpCost} MP` });
  }

  if (ability.damageDice) {
    if (ability.kind === 'magic') {
      chips.push({
        tone: 'magic',
        label: `${formatDiceInline(ability.damageDice)} Mag vs MagDef`,
      });
    } else {
      chips.push({
        tone: 'damage',
        label: `${formatDiceInline(ability.damageDice)} Phys vs AC`,
      });
    }
  }

  if (ability.healDice) {
    const bonus = ability.id === 'twin_blessing' && signatureRank >= 1 ? 4 : 0;
    const dice =
      bonus > 0
        ? { ...ability.healDice, flat: (ability.healDice.flat ?? 0) + bonus }
        : ability.healDice;
    chips.push({ tone: 'heal', label: `Heal ${formatDiceInline(dice)}` });
  }

  // Range / Shape chip
  if (ability.id === 'first_aid') {
    chips.push({ tone: 'range', label: 'Move Range' });
  } else if (ability.dashRange) {
    chips.push({ tone: 'range', label: `Dash ${ability.dashRange} + Strike` });
  } else if (ability.targetType === 'party') {
    chips.push({ tone: 'range', label: 'Whole Party' });
  } else if (ability.targetType === 'self') {
    chips.push({ tone: 'range', label: 'Self' });
  } else if (ability.targetType === 'adjacent_enemies') {
    chips.push({ tone: 'range', label: 'Adjacent 3x3' });
  } else if (ability.targetType === 'tile_aoe') {
    const reach = ability.range >= 30 ? 'Full-Room LOS' : `Range ${ability.range}`;
    chips.push({ tone: 'range', label: `${reach} · 3x3 AoE` });
  } else if (ability.range >= 30) {
    chips.push({ tone: 'range', label: 'Full-Room LOS' });
  } else if (ability.range === 1) {
    chips.push({ tone: 'range', label: 'Melee 8-way' });
  } else if (ability.range > 1) {
    chips.push({ tone: 'range', label: `Range ${ability.range}` });
  }

  // Buff / Debuff modifiers & durations
  if (ability.buff) {
    const parts: string[] = [];
    if (ability.buff.attackMod) {
      parts.push(`${ability.buff.attackMod > 0 ? '+' : ''}${ability.buff.attackMod} Atk`);
    }
    if (ability.buff.magicMod) {
      parts.push(`${ability.buff.magicMod > 0 ? '+' : ''}${ability.buff.magicMod} Mag`);
    }
    if (ability.buff.acMod) {
      parts.push(`${ability.buff.acMod > 0 ? '+' : ''}${ability.buff.acMod} AC`);
    }
    if (ability.buff.magicDefMod) {
      parts.push(
        `${ability.buff.magicDefMod > 0 ? '+' : ''}${ability.buff.magicDefMod} MagDef`,
      );
    }
    if (ability.buff.moveMod) {
      parts.push(`${ability.buff.moveMod > 0 ? '+' : ''}${ability.buff.moveMod} Move`);
    }
    if (ability.buff.markTarget) {
      parts.push(`Marked +${signatureRank >= 1 && ability.id === 'hunters_mark' ? 3 : 2} Hit`);
    }
    if (parts.length > 0) {
      chips.push({
        tone: 'buff',
        label: `${parts.join('/')} · ${ability.buff.durationRounds}r`,
      });
    }
  }

  if (ability.tauntRadius) {
    chips.push({ tone: 'buff', label: `Taunt ${ability.tauntRadius}` });
  }
  if (ability.canRevive) {
    chips.push({ tone: 'heal', label: 'Revives' });
  }
  if (ability.twinable) {
    chips.push({ tone: 'buff', label: 'Twinable' });
  }
  if (ability.ignoresEnemyCollision) {
    chips.push({ tone: 'range', label: 'Ignores Foes' });
  }

  return chips;
}
