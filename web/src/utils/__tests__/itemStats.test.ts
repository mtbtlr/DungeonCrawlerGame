import { describe, expect, it } from 'vitest';
import {
  CONSUMABLE_DEFS,
  createStarterCharacter,
  EQUIPMENT_DEFS,
} from '@dungeon/shared';
import {
  computeEquipStatDiff,
  formatConsumableStats,
  formatEquipmentStats,
} from '../itemStats.js';

describe('itemStats helpers', () => {
  it('formats weapon, armor, and consumable stat chips clearly', () => {
    const bowChips = formatEquipmentStats(EQUIPMENT_DEFS['longbow']!);
    expect(bowChips).toContain('1d6+1 Physical');
    expect(bowChips).toContain('Full-Room LOS');
    expect(bowChips).toContain('+1 ATK');

    const plateChips = formatEquipmentStats(EQUIPMENT_DEFS['heavy_plate']!);
    expect(plateChips).toContain('+3 AC');
    expect(plateChips).toContain('-1 MagDef');

    const potionChips = formatConsumableStats(CONSUMABLE_DEFS['minor_health_potion']!);
    expect(potionChips).toContain('+12 HP');

    const flaskChips = formatConsumableStats(CONSUMABLE_DEFS['fire_flask']!);
    expect(flaskChips).toContain('2d6+1 AoE');
  });

  it('computes accurate equip and unequip stat diffs', () => {
    const fighter = createStarterCharacter({
      id: 'f1',
      ownerUid: 'u1',
      name: 'Bram',
      raceId: 'human',
      classId: 'fighter',
    });

    const equipDiff = computeEquipStatDiff(fighter, EQUIPMENT_DEFS['heavy_plate']!, 'armor');
    expect(equipDiff.changes.find((c) => c.label === 'AC')?.delta).toBe(1);
    expect(equipDiff.changes.find((c) => c.label === 'MagDef')?.delta).toBe(-1);

    const unequipWpnDiff = computeEquipStatDiff(fighter, null, 'weapon');
    expect(unequipWpnDiff.damageChange).toEqual({
      before: '1d10+2 Physical',
      after: '1d4 Physical',
    });
    expect(unequipWpnDiff.changes.find((c) => c.label === 'ATK')?.delta).toBe(-1);
  });
});
