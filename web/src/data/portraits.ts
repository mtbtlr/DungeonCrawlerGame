import type { ClassId, RaceId } from '@dungeon/shared';

export interface PresetPortrait {
  id: string;
  label: string;
  classId: ClassId;
  raceId: RaceId;
  src: string;
}

export const PRESET_PORTRAITS: readonly PresetPortrait[] = [
  {
    id: 'fighter_vanguard',
    label: 'Human Vanguard',
    classId: 'fighter',
    raceId: 'human',
    src: '/portraits/fighter_vanguard.jpg',
  },
  {
    id: 'fighter_shieldmaiden',
    label: 'Dwarf Shieldmaiden',
    classId: 'fighter',
    raceId: 'dwarf',
    src: '/portraits/fighter_shieldmaiden.jpg',
  },
  {
    id: 'berserker_reaver',
    label: 'Half-Orc Reaver',
    classId: 'berserker',
    raceId: 'half_orc',
    src: '/portraits/berserker_reaver.jpg',
  },
  {
    id: 'berserker_valkyrie',
    label: 'Human Valkyrie',
    classId: 'berserker',
    raceId: 'human',
    src: '/portraits/berserker_valkyrie.jpg',
  },
  {
    id: 'paladin_crusader',
    label: 'Human Crusader',
    classId: 'paladin',
    raceId: 'human',
    src: '/portraits/paladin_crusader.jpg',
  },
  {
    id: 'paladin_oathkeeper',
    label: 'Elf Oathkeeper',
    classId: 'paladin',
    raceId: 'elf',
    src: '/portraits/paladin_oathkeeper.jpg',
  },
  {
    id: 'rogue_shadow',
    label: 'Elf Shadow',
    classId: 'rogue',
    raceId: 'elf',
    src: '/portraits/rogue_shadow.jpg',
  },
  {
    id: 'rogue_cutpurse',
    label: 'Halfling Cutpurse',
    classId: 'rogue',
    raceId: 'halfling',
    src: '/portraits/rogue_cutpurse.jpg',
  },
  {
    id: 'ranger_warden',
    label: 'Elf Warden',
    classId: 'ranger',
    raceId: 'elf',
    src: '/portraits/ranger_warden.jpg',
  },
  {
    id: 'ranger_tracker',
    label: 'Human Tracker',
    classId: 'ranger',
    raceId: 'human',
    src: '/portraits/ranger_tracker.jpg',
  },
  {
    id: 'wizard_pyromancer',
    label: 'Human Pyromancer',
    classId: 'wizard',
    raceId: 'human',
    src: '/portraits/wizard_pyromancer.jpg',
  },
  {
    id: 'wizard_arcanist',
    label: 'Elf Arcanist',
    classId: 'wizard',
    raceId: 'elf',
    src: '/portraits/wizard_arcanist.jpg',
  },
  {
    id: 'white_wizard_oracle',
    label: 'Dwarf Oracle',
    classId: 'white_wizard',
    raceId: 'dwarf',
    src: '/portraits/white_wizard_oracle.jpg',
  },
];

export function getDefaultPortraitForClass(classId: ClassId): string {
  return (
    PRESET_PORTRAITS.find((p) => p.classId === classId)?.src ??
    PRESET_PORTRAITS[0]!.src
  );
}
