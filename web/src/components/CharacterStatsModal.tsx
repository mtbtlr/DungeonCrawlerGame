import React from 'react';
import {
  CLASS_DEFS,
  computeEffectiveStats,
  EQUIPMENT_DEFS,
  getUnitEffectiveAc,
  getUnitEffectiveAttack,
  getUnitEffectiveMagic,
  getUnitEffectiveMagicDef,
  getUnitEffectiveMove,
  getUnlockedAbilities,
  LEVEL_XP_THRESHOLDS,
  MAX_LEVEL,
  RACE_DEFS,
  type CharacterDoc,
  type CombatUnit,
  type EquipmentSlot,
} from '@dungeon/shared';
import { formatDice, formatEquipmentStats, formatRange } from '../utils/itemStats.js';
import { RuneBonusChips, RuneGlyphIcon } from './RuneGlyph.js';

interface CharacterStatsModalProps {
  character: CharacterDoc;
  combatUnit?: CombatUnit;
  onClose: () => void;
}

const SLOT_LABELS: Record<EquipmentSlot, string> = {
  weapon: 'Weapon',
  armor: 'Armor',
  trinket: 'Trinket',
};

export const CharacterStatsModal: React.FC<CharacterStatsModalProps> = ({
  character,
  combatUnit,
  onClose,
}) => {
  const cls = CLASS_DEFS[character.classId];
  const race = RACE_DEFS[character.raceId];
  const baseStats = computeEffectiveStats(character);

  const hp = combatUnit ? combatUnit.hp : character.currentHp;
  const maxHp = combatUnit ? combatUnit.maxHp : baseStats.maxHp;
  const mp = combatUnit ? combatUnit.mp : character.currentMp;
  const maxMp = combatUnit ? combatUnit.maxMp : baseStats.maxMp;

  const atk = combatUnit ? getUnitEffectiveAttack(combatUnit) : baseStats.attackBonus;
  const mag = combatUnit ? getUnitEffectiveMagic(combatUnit) : baseStats.magicBonus;
  const ac = combatUnit ? getUnitEffectiveAc(combatUnit) : baseStats.ac;
  const magDef = combatUnit ? getUnitEffectiveMagicDef(combatUnit) : baseStats.magicDefense;
  const move = combatUnit ? getUnitEffectiveMove(combatUnit) : baseStats.moveRange;

  const nextThreshold =
    character.level < MAX_LEVEL ? LEVEL_XP_THRESHOLDS[character.level] : undefined;
  const chosenPerks = cls.perks.filter((p) => character.perks.includes(p.id));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxHeight: '85vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {character.portraitDataUrl && (
            <img
              src={character.portraitDataUrl}
              alt={character.name}
              width={72}
              height={72}
              className="portrait-frame"
            />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ margin: 0, color: 'var(--gold)', fontSize: '1.3rem' }}>
              {character.name}
            </h2>
            <div className="small">
              Lv {character.level} {race.name} {cls.name}
            </div>
            <div className="small muted">
              XP: {character.xp}
              {nextThreshold !== undefined ? ` / ${nextThreshold}` : ' (MAX)'} • {character.gold}g
            </div>
          </div>
        </div>

        {/* Live HP & MP */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div>
            <div className="small">
              HP {hp}/{maxHp}
            </div>
            <div className="bar hp">
              <span style={{ width: `${Math.min(100, maxHp > 0 ? (hp / maxHp) * 100 : 0)}%` }} />
            </div>
          </div>
          <div>
            <div className="small">
              MP {mp}/{maxMp}
            </div>
            <div className="bar mp">
              <span style={{ width: `${Math.min(100, maxMp > 0 ? (mp / maxMp) * 100 : 0)}%` }} />
            </div>
          </div>
        </div>

        {combatUnit && combatUnit.buffs.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {combatUnit.buffs.map((b) => (
              <span key={`${b.id}_${b.sourceId}`} className="badge gold">
                {b.name} ({b.remainingRounds} rd)
              </span>
            ))}
          </div>
        )}

        {/* Complete Effective Stats Grid */}
        <div className="stats-grid">
          <div className="stat-tile">
            <span className="small muted">Attack</span>
            <strong>{atk >= 0 ? `+${atk}` : atk}</strong>
          </div>
          <div className="stat-tile">
            <span className="small muted">Magic</span>
            <strong>{mag >= 0 ? `+${mag}` : mag}</strong>
          </div>
          <div className="stat-tile">
            <span className="small muted">Armor Class (AC)</span>
            <strong>{ac}</strong>
          </div>
          <div className="stat-tile">
            <span className="small muted">Magic Defense</span>
            <strong>{magDef}</strong>
          </div>
          <div className="stat-tile">
            <span className="small muted">Move Range</span>
            <strong>{move} tiles</strong>
          </div>
          <div className="stat-tile">
            <span className="small muted">Weapon Damage</span>
            <strong>
              {formatDice(baseStats.weaponDamageDice)}{' '}
              {baseStats.weaponDamageKind === 'magic' ? 'Mag' : 'Phys'}
            </strong>
          </div>
          <div className="stat-tile">
            <span className="small muted">Weapon Range</span>
            <strong>{formatRange(baseStats.weaponRange)}</strong>
          </div>
          <div className="stat-tile">
            <span className="small muted">Defend MP Regen</span>
            <strong>+{baseStats.defendMpRegen} MP</strong>
          </div>
          <div className="stat-tile">
            <span className="small muted">Skill Check Bonus</span>
            <strong>
              {baseStats.skillCheckBonus >= 0
                ? `+${baseStats.skillCheckBonus}`
                : baseStats.skillCheckBonus}
            </strong>
          </div>
        </div>

        {/* Racial Passive & Perks */}
        <div className="item-detail-card">
          <div className="small">
            <strong style={{ color: 'var(--gold)' }}>{race.passiveName}:</strong>{' '}
            {race.passiveDescription}
          </div>
          {chosenPerks.map((perk) => (
            <div key={perk.id} className="small" style={{ marginTop: 4 }}>
              <strong style={{ color: 'var(--ok)' }}>Perk — {perk.name}:</strong>{' '}
              {perk.description}
            </div>
          ))}
        </div>

        {/* Equipped Gear Summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <strong className="small" style={{ color: 'var(--gold)' }}>
            Equipped Gear
          </strong>
          {(['weapon', 'armor', 'trinket'] as const).map((slot) => {
            const equipId = character.equipment[slot];
            const item = equipId ? EQUIPMENT_DEFS[equipId] : undefined;
            const chips = item ? formatEquipmentStats(item) : [];
            return (
              <div key={slot} className="item-detail-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="small muted">{SLOT_LABELS[slot]}</span>
                  <strong className="small">
                    {item
                      ? item.name
                      : slot === 'weapon'
                        ? 'Unarmed (1d4 Physical)'
                        : 'None'}
                  </strong>
                </div>
                {chips.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                    {chips.map((chip) => (
                      <span key={chip} className="stat-chip">
                        {chip}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Unlocked Runes Summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <strong className="small" style={{ color: 'var(--gold)' }}>
            Unlocked Runes
          </strong>
          {getUnlockedAbilities(character.classId, character.level).map((rune) => (
            <div key={rune.id} className="item-detail-card">
              <div className="rune-btn-header">
                <span className="rune-btn-title">
                  <RuneGlyphIcon abilityId={rune.id} size={22} />
                  <strong className="small">{rune.name}</strong>
                </span>
                <span className="small muted">Lv {rune.unlockLevel}</span>
              </div>
              <RuneBonusChips ability={rune} signatureRank={character.signatureRank} />
            </div>
          ))}
        </div>

        <button className="primary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
};
