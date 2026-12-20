import React from 'react';
import {
  formatAbilityBonusChips,
  getRuneGlyph,
  type AbilityDef,
  type RuneBonusChipTone,
} from '@dungeon/shared';

interface RuneGlyphIconProps {
  abilityId: string;
  size?: number;
  className?: string;
}

export const RuneGlyphIcon: React.FC<RuneGlyphIconProps> = ({
  abilityId,
  size = 24,
  className,
}) => {
  const glyph = getRuneGlyph(abilityId);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={className ? `rune-glyph-icon ${className}` : 'rune-glyph-icon'}
      style={{ filter: `drop-shadow(0 0 4px ${glyph.glowColor})`, flexShrink: 0 }}
    >
      <rect
        x={4}
        y={4}
        width={92}
        height={92}
        rx={16}
        fill="rgba(10, 8, 18, 0.78)"
        stroke={glyph.color}
        strokeWidth={3}
        strokeOpacity={0.55}
      />
      {glyph.polygon && (
        <polygon
          points={glyph.polygon.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke={glyph.color}
          strokeWidth={6}
          strokeLinejoin="round"
        />
      )}
      {glyph.circles?.map(([cx, cy, r], idx) => (
        <circle
          key={`c-${idx}`}
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={glyph.color}
          strokeWidth={6}
        />
      ))}
      {glyph.lines.map(([x1, y1, x2, y2], idx) => (
        <line
          key={`l-${idx}`}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={glyph.color}
          strokeWidth={7}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
};

interface RuneBonusChipsProps {
  ability: AbilityDef;
  signatureRank?: number;
}

const TONE_CLASS: Record<RuneBonusChipTone, string> = {
  cost: 'rune-chip--cost',
  damage: 'rune-chip--damage',
  magic: 'rune-chip--magic',
  heal: 'rune-chip--heal',
  buff: 'rune-chip--buff',
  range: 'rune-chip--range',
  trade: 'rune-chip--trade',
};

export const RuneBonusChips: React.FC<RuneBonusChipsProps> = ({
  ability,
  signatureRank = 0,
}) => {
  const chips = formatAbilityBonusChips(ability, signatureRank);
  return (
    <div className="rune-chips">
      {chips.map((chip, idx) => (
        <span key={`${chip.tone}-${idx}`} className={`rune-chip ${TONE_CLASS[chip.tone]}`}>
          {chip.label}
        </span>
      ))}
    </div>
  );
};
