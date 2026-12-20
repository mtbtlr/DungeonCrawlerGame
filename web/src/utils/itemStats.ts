import {
  computeEffectiveStats,
  type CharacterDoc,
  type ConsumableItemDef,
  type EquipmentItemDef,
  type EquipmentSlot,
  type StatModifiers,
} from '@dungeon/shared';

export interface StatDiffEntry {
  label: string;
  before: number;
  after: number;
  delta: number;
}

export interface EquipStatDiff {
  changes: StatDiffEntry[];
  damageChange?: { before: string; after: string };
  rangeChange?: { before: string; after: string };
}

export function formatDice(dice: { count: number; sides: number; flat?: number }): string {
  if (!dice.flat) return `${dice.count}d${dice.sides}`;
  return dice.flat > 0
    ? `${dice.count}d${dice.sides}+${dice.flat}`
    : `${dice.count}d${dice.sides}${dice.flat}`;
}

export function formatRange(range: number): string {
  return range >= 30 ? 'Full-Room LOS' : `Range ${range}`;
}

function signed(val: number): string {
  return val >= 0 ? `+${val}` : `${val}`;
}

export function formatStatModifiers(mods: StatModifiers): string[] {
  const chips: string[] = [];
  if (mods.attackBonus) chips.push(`${signed(mods.attackBonus)} ATK`);
  if (mods.magicBonus) chips.push(`${signed(mods.magicBonus)} MAG`);
  if (mods.ac) chips.push(`${signed(mods.ac)} AC`);
  if (mods.magicDefense) chips.push(`${signed(mods.magicDefense)} MagDef`);
  if (mods.maxHp) chips.push(`${signed(mods.maxHp)} Max HP`);
  if (mods.maxMp) chips.push(`${signed(mods.maxMp)} Max MP`);
  if (mods.moveRange) chips.push(`${signed(mods.moveRange)} Move`);
  if (mods.defendMpRegen) chips.push(`${signed(mods.defendMpRegen)} Def MP`);
  if (mods.skillCheckBonus) chips.push(`${signed(mods.skillCheckBonus)} Skill`);
  return chips;
}

export function formatWeaponStats(item: EquipmentItemDef): string[] {
  const chips: string[] = [];
  if (item.damageDice) {
    const kind = item.damageKind === 'magic' ? 'Magic' : 'Physical';
    chips.push(`${formatDice(item.damageDice)} ${kind}`);
  }
  if (item.range !== undefined) {
    chips.push(formatRange(item.range));
  }
  chips.push(...formatStatModifiers(item.modifiers));
  return chips;
}

export function formatEquipmentStats(item: EquipmentItemDef): string[] {
  if (item.slot === 'weapon') return formatWeaponStats(item);
  return formatStatModifiers(item.modifiers);
}

export function formatConsumableStats(item: ConsumableItemDef): string[] {
  const chips: string[] = [];
  if (item.healHp) chips.push(`+${item.healHp} HP`);
  if (item.restoreMp) chips.push(`+${item.restoreMp} MP`);
  if (item.revive) chips.push('Revives Downed');
  if (item.clearDebuffs) chips.push('Clears Debuffs');
  if (item.acBonusRounds) {
    chips.push(`+${item.acBonusRounds.acMod} AC (${item.acBonusRounds.rounds} rd)`);
  }
  if (item.aoeDamageDice) chips.push(`${formatDice(item.aoeDamageDice)} AoE`);
  if (item.range > 0) chips.push(formatRange(item.range));
  return chips;
}

export function computeEquipStatDiff(
  character: CharacterDoc,
  nextEquip: EquipmentItemDef | null,
  slot: EquipmentSlot,
): EquipStatDiff {
  const before = computeEffectiveStats(character);
  const simulated: CharacterDoc = {
    ...character,
    equipment: {
      ...character.equipment,
      [slot]: nextEquip ? nextEquip.id : null,
    },
  };
  const after = computeEffectiveStats(simulated);

  const tracked: Array<[string, number, number]> = [
    ['ATK', before.attackBonus, after.attackBonus],
    ['MAG', before.magicBonus, after.magicBonus],
    ['AC', before.ac, after.ac],
    ['MagDef', before.magicDefense, after.magicDefense],
    ['Max HP', before.maxHp, after.maxHp],
    ['Max MP', before.maxMp, after.maxMp],
    ['Move', before.moveRange, after.moveRange],
    ['Def MP', before.defendMpRegen, after.defendMpRegen],
  ];

  const changes: StatDiffEntry[] = [];
  for (const [label, b, a] of tracked) {
    if (a !== b) {
      changes.push({ label, before: b, after: a, delta: a - b });
    }
  }

  const beforeDmg = `${formatDice(before.weaponDamageDice)} ${before.weaponDamageKind === 'magic' ? 'Magic' : 'Physical'}`;
  const afterDmg = `${formatDice(after.weaponDamageDice)} ${after.weaponDamageKind === 'magic' ? 'Magic' : 'Physical'}`;
  const damageChange = beforeDmg !== afterDmg ? { before: beforeDmg, after: afterDmg } : undefined;

  const beforeRange = formatRange(before.weaponRange);
  const afterRange = formatRange(after.weaponRange);
  const rangeChange = beforeRange !== afterRange ? { before: beforeRange, after: afterRange } : undefined;

  return { changes, damageChange, rangeChange };
}
