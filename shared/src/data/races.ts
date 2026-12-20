import type { RaceDef, RaceId } from '../types/schema.js';

export const RACE_DEFS: Record<RaceId, RaceDef> = {
  human: {
    id: 'human',
    name: 'Human',
    statSummary: '+1 Attack, +1 Magic, +1 Max MP',
    passiveId: 'adaptable',
    passiveName: 'Adaptable',
    passiveDescription: '+1 starting Max MP and +2 bonus on exploration skill checks.',
    modifiers: {
      attackBonus: 1,
      magicBonus: 1,
      maxMp: 1,
      skillCheckBonus: 2,
    },
  },
  elf: {
    id: 'elf',
    name: 'Elf',
    statSummary: '+1 Magic Defense, +1 Move',
    passiveId: 'fleet_footed',
    passiveName: 'Fleet-Footed',
    passiveDescription: '+1 Move range on the combat grid.',
    modifiers: {
      magicDefense: 1,
      moveRange: 1,
    },
  },
  dwarf: {
    id: 'dwarf',
    name: 'Dwarf',
    statSummary: '+6 Max HP, +1 Defend MP Regen',
    passiveId: 'iron_resolve',
    passiveName: 'Iron Resolve',
    passiveDescription: 'Defend restores +1 extra MP and grants +1 Magic Defense.',
    modifiers: {
      maxHp: 6,
      magicDefense: 1,
      defendMpRegen: 1,
    },
  },
  halfling: {
    id: 'halfling',
    name: 'Halfling',
    statSummary: '+1 AC',
    passiveId: 'lucky',
    passiveName: 'Lucky',
    passiveDescription: 'Once per combat, automatically reroll a Natural 1 fumble.',
    modifiers: {
      ac: 1,
    },
  },
  half_orc: {
    id: 'half_orc',
    name: 'Half-Orc',
    statSummary: '+1 Attack, +3 Max HP',
    passiveId: 'relentless',
    passiveName: 'Relentless',
    passiveDescription: 'Once per dungeon, dropping to 0 HP leaves you standing at 1 HP.',
    modifiers: {
      attackBonus: 1,
      maxHp: 3,
    },
  },
};

export const RACE_LIST: readonly RaceDef[] = Object.values(RACE_DEFS);
