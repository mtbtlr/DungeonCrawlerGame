import type { BiomeId } from '@dungeon/shared';

export type AmbientParticleKind = 'dust' | 'ember' | 'snow' | 'spore' | 'star';

export interface BiomePalette {
  id: BiomeId;
  label: string;
  bgFill: string;
  floorA: string;
  floorB: string;
  floorInnerA: string;
  floorInnerB: string;
  floorHighlightA: string;
  floorHighlightB: string;
  floorShadow: string;
  crack: string;
  accentA: string;
  accentB: string;
  wallBg: string;
  wallCap: string;
  wallCapHi: string;
  wallCapShade: string;
  brickA: string;
  brickB: string;
  brickC: string;
  brickD: string;
  brickE: string;
  brickHiA: string;
  brickHiB: string;
  brickHiC: string;
  doorArch: string;
  doorFrame: string;
  doorPlank: string;
  doorSeam: string;
  bossDoorPlank: string;
  bossDoorSeam: string;
  bossSigil: string;
  torchOuter: string;
  torchMid: string;
  torchCore: string;
  torchGlowRgb: string;
  particle: {
    kind: AmbientParticleKind;
    colors: string[];
    vx: number;
    vy: number;
    count: number;
    size: number;
  };
}

export const BIOME_PALETTES: Record<BiomeId, BiomePalette> = {
  sunken_crypt: {
    id: 'sunken_crypt',
    label: 'Sunken Crypt',
    bgFill: '#09070f',
    floorA: '#2b253c',
    floorB: '#252035',
    floorInnerA: '#2f2942',
    floorInnerB: '#29233a',
    floorHighlightA: '#3b3454',
    floorHighlightB: '#37304d',
    floorShadow: '#1e192b',
    crack: '#1c1728',
    accentA: '#3a4a3f',
    accentB: '#4b6352',
    wallBg: '#110e19',
    wallCap: '#4c4566',
    wallCapHi: '#69608c',
    wallCapShade: '#312c45',
    brickA: '#39334d',
    brickB: '#413a57',
    brickC: '#322d44',
    brickD: '#3b3550',
    brickE: '#2f2a40',
    brickHiA: '#4f476b',
    brickHiB: '#585075',
    brickHiC: '#4d4666',
    doorArch: '#544b6e',
    doorFrame: '#2a1d17',
    doorPlank: '#8a5226',
    doorSeam: '#5e3516',
    bossDoorPlank: '#6d1b2b',
    bossDoorSeam: '#47101a',
    bossSigil: '#ff637d',
    torchOuter: '#ff771c',
    torchMid: '#ffc43d',
    torchCore: '#fff5cc',
    torchGlowRgb: '255, 175, 64',
    particle: {
      kind: 'dust',
      colors: ['rgba(200, 195, 225, 0.36)', 'rgba(155, 150, 190, 0.25)'],
      vx: 6,
      vy: 4,
      count: 24,
      size: 2,
    },
  },
  lava_vault: {
    id: 'lava_vault',
    label: 'Lava Vault',
    bgFill: '#120708',
    floorA: '#331d1d',
    floorB: '#2b1717',
    floorInnerA: '#3a2220',
    floorInnerB: '#301b1b',
    floorHighlightA: '#4f2d28',
    floorHighlightB: '#472824',
    floorShadow: '#1c0d0d',
    crack: '#ff6b2b',
    accentA: '#8f2614',
    accentB: '#ff9438',
    wallBg: '#160808',
    wallCap: '#59322c',
    wallCapHi: '#7a453c',
    wallCapShade: '#361b18',
    brickA: '#422320',
    brickB: '#4d2925',
    brickC: '#361c1a',
    brickD: '#452420',
    brickE: '#2e1614',
    brickHiA: '#66362f',
    brickHiB: '#733d35',
    brickHiC: '#5e322b',
    doorArch: '#63372f',
    doorFrame: '#24100d',
    doorPlank: '#6e2c1d',
    doorSeam: '#471810',
    bossDoorPlank: '#911f18',
    bossDoorSeam: '#540e0a',
    bossSigil: '#ffb040',
    torchOuter: '#ff4814',
    torchMid: '#ff9d2e',
    torchCore: '#fff1b8',
    torchGlowRgb: '255, 110, 40',
    particle: {
      kind: 'ember',
      colors: ['rgba(255, 145, 48, 0.85)', 'rgba(255, 86, 34, 0.72)', 'rgba(255, 222, 120, 0.8)'],
      vx: 10,
      vy: -26,
      count: 34,
      size: 3,
    },
  },
  frozen_sanctum: {
    id: 'frozen_sanctum',
    label: 'Frozen Sanctum',
    bgFill: '#070f1a',
    floorA: '#1e324a',
    floorB: '#192b40',
    floorInnerA: '#243c59',
    floorInnerB: '#1f344d',
    floorHighlightA: '#3b608a',
    floorHighlightB: '#33547a',
    floorShadow: '#122030',
    crack: '#88d4ff',
    accentA: '#549bc7',
    accentB: '#ccf0ff',
    wallBg: '#0a1421',
    wallCap: '#4c759e',
    wallCapHi: '#7cb1e0',
    wallCapShade: '#2d4966',
    brickA: '#304e6e',
    brickB: '#385b80',
    brickC: '#27405c',
    brickD: '#325273',
    brickE: '#223852',
    brickHiA: '#5882ad',
    brickHiB: '#6692bf',
    brickHiC: '#4d77a3',
    doorArch: '#5d8bb8',
    doorFrame: '#16283d',
    doorPlank: '#3b6b8f',
    doorSeam: '#23445e',
    bossDoorPlank: '#2c4f82',
    bossDoorSeam: '#1a3154',
    bossSigil: '#9ee8ff',
    torchOuter: '#3bb4ff',
    torchMid: '#8be0ff',
    torchCore: '#f0fcff',
    torchGlowRgb: '110, 210, 255',
    particle: {
      kind: 'snow',
      colors: ['rgba(225, 244, 255, 0.78)', 'rgba(170, 220, 255, 0.62)'],
      vx: -12,
      vy: 22,
      count: 34,
      size: 2,
    },
  },
  mossy_ruins: {
    id: 'mossy_ruins',
    label: 'Mossy Ruins',
    bgFill: '#08100c',
    floorA: '#233329',
    floorB: '#1e2c23',
    floorInnerA: '#293b30',
    floorInnerB: '#233329',
    floorHighlightA: '#3b5443',
    floorHighlightB: '#354c3c',
    floorShadow: '#152019',
    crack: '#17211a',
    accentA: '#3b7345',
    accentB: '#6fcf73',
    wallBg: '#0c140e',
    wallCap: '#46614d',
    wallCapHi: '#62876b',
    wallCapShade: '#2b3d30',
    brickA: '#324537',
    brickB: '#3b5241',
    brickC: '#29382d',
    brickD: '#354a3a',
    brickE: '#243328',
    brickHiA: '#4d6b54',
    brickHiB: '#587a60',
    brickHiC: '#49664f',
    doorArch: '#526e58',
    doorFrame: '#1f1c14',
    doorPlank: '#6e5028',
    doorSeam: '#473318',
    bossDoorPlank: '#2c5938',
    bossDoorSeam: '#193621',
    bossSigil: '#98ff99',
    torchOuter: '#61d95e',
    torchMid: '#c0ff7a',
    torchCore: '#f6ffe0',
    torchGlowRgb: '140, 235, 110',
    particle: {
      kind: 'spore',
      colors: ['rgba(155, 255, 140, 0.65)', 'rgba(220, 255, 165, 0.5)', 'rgba(110, 210, 130, 0.55)'],
      vx: 8,
      vy: -9,
      count: 28,
      size: 2,
    },
  },
  astral_spire: {
    id: 'astral_spire',
    label: 'Astral Spire',
    bgFill: '#070514',
    floorA: '#1d163b',
    floorB: '#171130',
    floorInnerA: '#241b4a',
    floorInnerB: '#1e163d',
    floorHighlightA: '#3c2c73',
    floorHighlightB: '#342663',
    floorShadow: '#0f0a21',
    crack: '#8866ff',
    accentA: '#5f42cc',
    accentB: '#f7c95c',
    wallBg: '#09061a',
    wallCap: '#453480',
    wallCapHi: '#6b53bd',
    wallCapShade: '#261b4d',
    brickA: '#2b2054',
    brickB: '#332663',
    brickC: '#221942',
    brickD: '#2e2259',
    brickE: '#1d1538',
    brickHiA: '#503d94',
    brickHiB: '#5e48ab',
    brickHiC: '#493787',
    doorArch: '#5d47ad',
    doorFrame: '#160e2e',
    doorPlank: '#4a2b7a',
    doorSeam: '#2e194d',
    bossDoorPlank: '#6e1f6e',
    bossDoorSeam: '#401040',
    bossSigil: '#ffd866',
    torchOuter: '#9b59ff',
    torchMid: '#e08cff',
    torchCore: '#fff6ff',
    torchGlowRgb: '185, 130, 255',
    particle: {
      kind: 'star',
      colors: ['rgba(255, 224, 130, 0.8)', 'rgba(185, 145, 255, 0.72)', 'rgba(255, 255, 255, 0.75)'],
      vx: 3,
      vy: -6,
      count: 32,
      size: 2,
    },
  },
};

export function getBiomePalette(biomeId?: BiomeId): BiomePalette {
  if (biomeId && BIOME_PALETTES[biomeId]) {
    return BIOME_PALETTES[biomeId];
  }
  return BIOME_PALETTES.sunken_crypt;
}
