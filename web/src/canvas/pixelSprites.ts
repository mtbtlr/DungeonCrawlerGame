import {
  getRuneGlyph,
  type ClassId,
  type CombatVfxKind,
  type DungeonProp,
  type MonsterArchetype,
} from '@dungeon/shared';
import { getBiomePalette, type BiomePalette } from './biomes.js';

const HERO_COLORS: Record<
  ClassId,
  { primary: string; shade: string; trim: string; accent: string; hair: string }
> = {
  fighter: {
    primary: '#4f86d6',
    shade: '#2f5594',
    trim: '#d6e1f2',
    accent: '#f5c156',
    hair: '#5c3c24',
  },
  berserker: {
    primary: '#c94141',
    shade: '#7c2323',
    trim: '#e6b89c',
    accent: '#cfd8dc',
    hair: '#3d2118',
  },
  paladin: {
    primary: '#e6be4c',
    shade: '#9c771c',
    trim: '#fff9e6',
    accent: '#63a9ff',
    hair: '#c99342',
  },
  rogue: {
    primary: '#3fa37a',
    shade: '#226148',
    trim: '#252736',
    accent: '#dbe8e0',
    hair: '#1b1d26',
  },
  ranger: {
    primary: '#579c40',
    shade: '#305e21',
    trim: '#8f5d32',
    accent: '#e8e4a9',
    hair: '#784624',
  },
  wizard: {
    primary: '#7247cc',
    shade: '#432582',
    trim: '#cbb8ff',
    accent: '#ff7b3b',
    hair: '#b9b4d4',
  },
  white_wizard: {
    primary: '#ebe8fa',
    shade: '#a9a4c9',
    trim: '#f5d162',
    accent: '#7cd9ff',
    hair: '#e8d8b0',
  },
};

const MONSTER_COLORS: Record<
  MonsterArchetype,
  { body: string; shade: string; eye: string; trim: string }
> = {
  skirmisher: { body: '#66b34b', shade: '#396b27', eye: '#ffea54', trim: '#825732' },
  armored: { body: '#9ea8bd', shade: '#5c667a', eye: '#ff4d4d', trim: '#dce3f0' },
  brute: { body: '#a85845', shade: '#662e22', eye: '#ffae42', trim: '#d9c3b0' },
  caster: { body: '#8f47cc', shade: '#502178', eye: '#69f0ae', trim: '#caa4f5' },
};

function px(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  unit: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(
    Math.floor(ox + x * unit),
    Math.floor(oy + y * unit),
    Math.ceil(w * unit),
    Math.ceil(h * unit),
  );
}

/** 24x24 pixel-grid shaded stone floor tile with biome-themed cracks & accents. */
export function drawFloorTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  tx: number,
  ty: number,
  palette: BiomePalette = getBiomePalette(),
): void {
  const u = size / 24;
  const alt = (tx + ty) % 2 === 0;
  px(ctx, x, y, u, 0, 0, 24, 24, alt ? palette.floorA : palette.floorB);
  px(ctx, x, y, u, 1, 1, 22, 22, alt ? palette.floorInnerA : palette.floorInnerB);
  // Stone bevel highlight & shadow
  px(ctx, x, y, u, 1, 1, 22, 1, palette.floorHighlightA);
  px(ctx, x, y, u, 1, 1, 1, 22, palette.floorHighlightB);
  px(ctx, x, y, u, 1, 22, 22, 1, palette.floorShadow);
  px(ctx, x, y, u, 22, 1, 1, 22, palette.floorShadow);

  // Subtle biome details (lava seams, frost sheen, moss, starlight runes)
  const h = (tx * 31 + ty * 17) % 11;
  if (h === 0 || h === 3) {
    px(ctx, x, y, u, 6, 15, 4, 1, palette.crack);
    px(ctx, x, y, u, 9, 16, 2, 1, palette.crack);
    if (palette.id === 'lava_vault') {
      px(ctx, x, y, u, 7, 15, 2, 1, palette.accentB);
    }
  } else if (h === 5) {
    px(ctx, x, y, u, 16, 7, 2, 2, palette.accentA);
    px(ctx, x, y, u, 18, 8, 1, 1, palette.accentB);
    if (palette.id === 'mossy_ruins') {
      px(ctx, x, y, u, 14, 8, 2, 1, palette.accentA);
    }
  } else if (h === 7) {
    px(ctx, x, y, u, 5, 6, 2, 1, palette.floorHighlightA);
    px(
      ctx,
      x,
      y,
      u,
      14,
      18,
      2,
      1,
      palette.id === 'astral_spire' || palette.id === 'frozen_sanctum'
        ? palette.accentB
        : palette.floorHighlightB,
    );
  }
}

/** 24x24 pixel-grid chiseled stone wall/pillar with top cap and biome bricks. */
export function drawWallTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  palette: BiomePalette = getBiomePalette(),
): void {
  const u = size / 24;
  px(ctx, x, y, u, 0, 0, 24, 24, palette.wallBg);
  // Top cap
  px(ctx, x, y, u, 1, 1, 22, 9, palette.wallCap);
  px(ctx, x, y, u, 2, 2, 20, 2, palette.wallCapHi);
  px(ctx, x, y, u, 2, 8, 20, 1, palette.wallCapShade);
  // Front masonry bricks
  px(ctx, x, y, u, 1, 10, 10, 6, palette.brickA);
  px(ctx, x, y, u, 12, 10, 11, 6, palette.brickB);
  px(ctx, x, y, u, 1, 17, 6, 6, palette.brickC);
  px(ctx, x, y, u, 8, 17, 10, 6, palette.brickD);
  px(ctx, x, y, u, 19, 17, 4, 6, palette.brickE);
  // Top brick highlights
  px(ctx, x, y, u, 2, 11, 8, 1, palette.brickHiA);
  px(ctx, x, y, u, 13, 11, 9, 1, palette.brickHiB);
  px(ctx, x, y, u, 9, 18, 8, 1, palette.brickHiC);
  if (palette.id === 'mossy_ruins') {
    px(ctx, x, y, u, 4, 9, 2, 5, palette.accentA);
    px(ctx, x, y, u, 15, 9, 2, 4, palette.accentB);
  } else if (palette.id === 'frozen_sanctum') {
    px(ctx, x, y, u, 3, 2, 5, 1, palette.accentB);
    px(ctx, x, y, u, 14, 10, 3, 1, palette.accentB);
  } else if (palette.id === 'lava_vault') {
    px(ctx, x, y, u, 11, 11, 1, 5, palette.crack);
  } else if (palette.id === 'astral_spire') {
    px(ctx, x, y, u, 11, 12, 2, 2, palette.accentB);
  }
}

export function drawDoorTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  label: string,
  palette: BiomePalette = getBiomePalette(),
): void {
  const u = size / 24;
  const isBoss = label.toLowerCase().includes('boss');
  px(ctx, x, y, u, 0, 0, 24, 24, palette.wallBg);
  // Stone arch
  px(ctx, x, y, u, 1, 1, 22, 22, palette.doorArch);
  px(ctx, x, y, u, 3, 2, 18, 20, palette.doorFrame);
  // Planks
  px(ctx, x, y, u, 4, 3, 16, 19, isBoss ? palette.bossDoorPlank : palette.doorPlank);
  px(ctx, x, y, u, 8, 3, 1, 19, isBoss ? palette.bossDoorSeam : palette.doorSeam);
  px(ctx, x, y, u, 12, 3, 1, 19, isBoss ? palette.bossDoorSeam : palette.doorSeam);
  px(ctx, x, y, u, 16, 3, 1, 19, isBoss ? palette.bossDoorSeam : palette.doorSeam);
  // Iron bands & rune sigil
  px(ctx, x, y, u, 4, 7, 16, 2, '#3a374a');
  px(ctx, x, y, u, 4, 16, 16, 2, '#3a374a');
  px(ctx, x, y, u, 16, 11, 3, 3, '#ffd561');
  if (isBoss) {
    px(ctx, x, y, u, 10, 9, 4, 6, palette.bossSigil);
    px(ctx, x, y, u, 11, 10, 2, 4, '#fff0f3');
  }
}

export function drawPropSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  prop: DungeonProp,
  timeMs = 0,
  palette: BiomePalette = getBiomePalette(),
): void {
  const u = size / 24;
  if (prop.kind === 'torch') {
    const flicker = Math.sin(timeMs * 0.008 + prop.x * 2) * 0.5 + 0.5;
    // Soft biome-tinted torchlight glow halo
    const cx = x + size / 2;
    const cy = y + size * 0.42;
    const grad = ctx.createRadialGradient(
      cx,
      cy,
      size * 0.08,
      cx,
      cy,
      size * (1.2 + flicker * 0.25),
    );
    grad.addColorStop(0, `rgba(${palette.torchGlowRgb}, 0.34)`);
    grad.addColorStop(1, `rgba(${palette.torchGlowRgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - size * 1.4, cy - size * 1.4, size * 2.8, size * 2.8);

    // Brazier pedestal & flame
    px(ctx, x, y, u, 7, 14, 10, 7, palette.brickD);
    px(ctx, x, y, u, 6, 12, 12, 3, palette.wallCap);
    px(ctx, x, y, u, 8, 8, 8, 5, palette.torchOuter);
    px(ctx, x, y, u, 9, 5 + (flicker > 0.5 ? 0 : 1), 6, 5, palette.torchMid);
    px(ctx, x, y, u, 11, 6, 2, 3, palette.torchCore);
  } else if (prop.kind === 'chest') {
    const isVault = prop.label.toLowerCase().includes('vault');
    px(ctx, x, y, u, 4, 18, 16, 3, 'rgba(0,0,0,0.4)');
    px(ctx, x, y, u, 4, 10, 16, 9, isVault ? '#8a4f1b' : '#73411e');
    px(ctx, x, y, u, 4, 7, 16, 4, isVault ? '#d98a2b' : '#a6622f');
    px(ctx, x, y, u, 5, 8, 14, 1, isVault ? '#ffd561' : '#c98249');
    px(ctx, x, y, u, 4, 11, 16, 2, isVault ? '#ffe066' : '#f5c156');
    px(ctx, x, y, u, 10, 10, 4, 5, '#ffe07a');
    px(ctx, x, y, u, 11, 12, 2, 2, '#613c08');
  } else if (prop.kind === 'statue') {
    // Glowing Lore Monument
    const cx = x + size / 2;
    const cy = y + size * 0.45;
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 1.15);
    grad.addColorStop(0, 'rgba(120, 240, 216, 0.38)');
    grad.addColorStop(1, 'rgba(120, 240, 216, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - size, cy - size, size * 2, size * 2);

    px(ctx, x, y, u, 4, 16, 16, 5, '#4b5563');
    px(ctx, x, y, u, 6, 4, 12, 13, '#7b8794');
    px(ctx, x, y, u, 8, 6, 8, 9, '#9aa5b1');
    px(ctx, x, y, u, 10, 8, 4, 5, prop.interacted ? '#4b5563' : '#78f0d8');
  } else if (prop.kind === 'lever') {
    // Trap mechanism pedestal
    px(ctx, x, y, u, 5, 14, 14, 6, '#3e2d28');
    px(ctx, x, y, u, 8, 11, 8, 4, '#6b4d42');
    px(ctx, x, y, u, 11, 5, 2, 7, prop.interacted ? '#46c88a' : '#ffad5e');
    px(ctx, x, y, u, 9, 4, 6, 3, prop.interacted ? '#b9f6ca' : '#ff5d6c');
  } else if (prop.kind === 'altar') {
    // Glowing rune altar
    const cx = x + size / 2;
    const cy = y + size * 0.45;
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 1.1);
    grad.addColorStop(0, 'rgba(155, 100, 255, 0.35)');
    grad.addColorStop(1, 'rgba(155, 100, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - size, cy - size, size * 2, size * 2);

    px(ctx, x, y, u, 2, 11, 20, 10, '#4f4863');
    px(ctx, x, y, u, 3, 9, 18, 3, '#7b7196');
    px(ctx, x, y, u, 8, 4, 8, 5, '#a463ff');
    px(ctx, x, y, u, 10, 5, 4, 3, '#e9d6ff');
  } else if (prop.kind === 'table') {
    // Warm oak tavern table with pewter mug
    px(ctx, x, y, u, 2, 16, 20, 5, 'rgba(0,0,0,0.4)');
    px(ctx, x, y, u, 4, 14, 3, 7, '#3b2415');
    px(ctx, x, y, u, 17, 14, 3, 7, '#3b2415');
    px(ctx, x, y, u, 1, 7, 22, 9, '#6e4526');
    px(ctx, x, y, u, 2, 8, 20, 6, '#946138');
    px(ctx, x, y, u, 2, 8, 20, 1, '#ba814f');
    // Foam-topped tankard
    px(ctx, x, y, u, 15, 5, 4, 5, '#a8b0bc');
    px(ctx, x, y, u, 15, 5, 4, 1, '#fff5cc');
  } else if (prop.kind === 'barrel') {
    // Iron-banded oak ale cask
    px(ctx, x, y, u, 5, 18, 14, 3, 'rgba(0,0,0,0.42)');
    px(ctx, x, y, u, 5, 6, 14, 14, '#6b3e1f');
    px(ctx, x, y, u, 7, 6, 10, 14, '#87512a');
    px(ctx, x, y, u, 5, 9, 14, 2, '#3d4552');
    px(ctx, x, y, u, 5, 15, 14, 2, '#3d4552');
    px(ctx, x, y, u, 6, 4, 12, 3, '#a86b38');
    px(ctx, x, y, u, 8, 5, 8, 1, '#c98a50');
  } else {
    px(ctx, x, y, u, 4, 12, 7, 7, '#5a5270');
    px(ctx, x, y, u, 10, 14, 9, 6, '#484159');
    px(ctx, x, y, u, 8, 9, 6, 5, '#6b6285');
  }
}

export function drawHeroSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  classId: ClassId,
  name: string,
  options: {
    isDowned?: boolean;
    isDefending?: boolean;
    hpRatio: number;
    pose?: 'idle' | 'attack';
    flash?: boolean;
    shakeX?: number;
    timeMs?: number;
    isMoving?: boolean;
  },
): void {
  const u = size / 24;
  const pal = HERO_COLORS[classId];
  const isAttack = options.pose === 'attack';
  const timeMs = options.timeMs ?? 0;
  const breathe =
    !options.isDowned && !isAttack && !options.isMoving
      ? Math.round(Math.sin(timeMs * 0.0045 + name.length * 1.3)) * u * 0.7
      : 0;
  const stride = options.isMoving ? Math.sin(timeMs * 0.025) * u * 2 : 0;
  const ox = x + (options.shakeX ?? 0) + (isAttack ? size * 0.14 : 0);
  const oy = y + breathe;

  // Ground shadow
  px(ctx, x, y, u, 5, 19, 14, 3, 'rgba(0,0,0,0.48)');

  if (options.isDowned) {
    px(ctx, ox, oy, u, 3, 13, 18, 6, pal.shade);
    px(ctx, ox, oy, u, 5, 14, 12, 4, pal.primary);
    px(ctx, ox, oy, u, 2, 11, 6, 6, '#f0c4a8');
    px(ctx, ox, oy, u, 10, 5, 5, 5, '#ff4d5e');
    px(ctx, ox, oy, u, 11, 6, 3, 3, '#fff');
    return;
  }

  // Boots / legs with walk-cycle swing
  px(ctx, ox, oy + stride * 0.5, u, 7, 17, 4, 4, '#2a2230');
  px(ctx, ox, oy - stride * 0.5, u, 13, 17, 4, 4, '#2a2230');

  // Cloak / armor torso with multi-tone shading
  px(ctx, ox, oy, u, 5, 9, 14, 9, pal.shade);
  px(ctx, ox, oy, u, 6, 10, 12, 7, pal.primary);
  px(ctx, ox, oy, u, 8, 10, 8, 3, pal.trim);

  // Head & hair/helmet
  px(ctx, ox, oy, u, 7, 3, 10, 7, '#f2cbb0');
  px(ctx, ox, oy, u, 6, 2, 12, 3, pal.hair);
  if (classId === 'fighter' || classId === 'paladin') {
    px(ctx, ox, oy, u, 6, 2, 12, 2, pal.trim);
    px(ctx, ox, oy, u, 11, 0, 2, 3, pal.accent); // helm crest
  } else if (classId === 'wizard' || classId === 'white_wizard') {
    px(ctx, ox, oy, u, 4, 3, 16, 2, pal.primary);
    px(ctx, ox, oy, u, 7, 0, 10, 3, pal.shade);
  } else if (classId === 'rogue') {
    px(ctx, ox, oy, u, 5, 2, 14, 4, pal.trim);
    px(ctx, ox, oy, u, 7, 7, 10, 3, pal.trim); // mask
  }

  // Eyes
  px(ctx, ox, oy, u, 9, 6, 2, 2, '#181421');
  px(ctx, ox, oy, u, 14, 6, 2, 2, '#181421');

  // Class weapon (animated swing/cast on attack pose!)
  if (isAttack) {
    if (classId === 'wizard' || classId === 'white_wizard') {
      // Raised glowing rune staff
      px(ctx, ox, oy, u, 17, 3, 3, 15, '#785032');
      px(ctx, ox, oy, u, 16, 0, 6, 6, pal.accent);
      px(ctx, ox, oy, u, 18, 2, 2, 2, '#fff');
    } else if (classId === 'ranger') {
      // Drawn bow
      px(ctx, ox, oy, u, 18, 4, 2, 12, '#8a5a30');
      px(ctx, ox, oy, u, 15, 9, 9, 2, '#ffe082');
    } else {
      // Forward slash arc & extended weapon
      px(ctx, ox, oy, u, 16, 10, 10, 3, pal.accent);
      px(ctx, ox, oy, u, 21, 5, 3, 12, '#fff7d6');
      ctx.strokeStyle = 'rgba(255, 238, 170, 0.85)';
      ctx.lineWidth = Math.max(2, u * 1.6);
      ctx.beginPath();
      ctx.arc(ox + size * 0.72, oy + size * 0.5, size * 0.44, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
    }
  } else {
    px(ctx, ox, oy, u, 18, 6, 3, 12, pal.accent);
    if (classId === 'fighter' || classId === 'paladin') {
      // Shield on left arm
      px(ctx, ox, oy, u, 2, 10, 5, 7, pal.trim);
      px(ctx, ox, oy, u, 3, 11, 3, 5, pal.primary);
    }
  }

  // Hit flash overlay
  if (options.flash) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillRect(ox + u * 4, oy + u * 2, u * 16, u * 18);
  }

  if (options.isDefending) {
    ctx.strokeStyle = '#6ec6ff';
    ctx.lineWidth = Math.max(2, u * 1.4);
    ctx.strokeRect(ox + u * 2, oy + u * 2, size - u * 4, size - u * 4);
  }

  // Compact HP micro-bar
  const barW = Math.max(16, size - 8);
  ctx.fillStyle = '#09070f';
  ctx.fillRect(x + 4, y + 1, barW, 4);
  ctx.fillStyle = options.hpRatio > 0.35 ? '#46c88a' : '#ff5252';
  ctx.fillRect(x + 4, y + 1, Math.max(2, Math.floor(barW * options.hpRatio)), 4);

  if (size >= 38) {
    ctx.font = `bold ${Math.max(9, Math.floor(size * 0.19))}px ui-sans-serif, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillText(name.slice(0, 8), x + size / 2 + 1, y + size);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name.slice(0, 8), x + size / 2, y + size - 1);
  }
}

export function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  archetype: MonsterArchetype,
  isBoss: boolean,
  hpRatio: number,
  options?: {
    pose?: 'idle' | 'attack';
    flash?: boolean;
    shakeX?: number;
    timeMs?: number;
    isMoving?: boolean;
    dissolveT?: number;
  },
): void {
  const u = size / 24;
  const pal = MONSTER_COLORS[archetype];
  const isAttack = options?.pose === 'attack';
  const timeMs = options?.timeMs ?? 0;
  const dissolveT = options?.dissolveT ?? 0;
  const breathe =
    !isAttack && !options?.isMoving && dissolveT === 0
      ? Math.round(Math.sin(timeMs * 0.005 + x * 0.05)) * u * 0.8
      : 0;
  const hop = options?.isMoving ? Math.abs(Math.sin(timeMs * 0.02)) * u * -2.2 : 0;
  const ox = x + (options?.shakeX ?? 0) - (isAttack ? size * 0.14 : 0);
  const oy = y - (isAttack ? size * 0.06 : 0) + breathe + hop;
  const pad = isBoss ? 2 : 4;

  ctx.save();
  if (dissolveT > 0) {
    ctx.globalAlpha = Math.max(0, 1 - dissolveT * 1.15);
  }

  px(ctx, x, y, u, 4, 19, 16, 3, 'rgba(0,0,0,0.52)');
  px(ctx, ox, oy, u, pad, pad + 2, 24 - pad * 2, 18 - pad, pal.shade);
  px(ctx, ox, oy, u, pad + 1, pad + 3, 22 - pad * 2, 15 - pad, pal.body);
  px(ctx, ox, oy, u, pad + 1, pad + 3, 22 - pad * 2, 3, pal.trim);

  // Fierce eyes (brighter when attacking!)
  px(ctx, ox, oy, u, 7, 9, 3, 3, isAttack ? '#ffffff' : pal.eye);
  px(ctx, ox, oy, u, 14, 9, 3, 3, isAttack ? '#ffffff' : pal.eye);
  // Mouth / fangs
  px(ctx, ox, oy, u, 8, 15, 8, 2, '#1d1016');
  px(ctx, ox, oy, u, 9, 15, 2, 1, '#fff');
  px(ctx, ox, oy, u, 13, 15, 2, 1, '#fff');

  if (isBoss) {
    // Crown horns & dark aura
    px(ctx, ox, oy, u, 4, 0, 3, 5, '#f5c156');
    px(ctx, ox, oy, u, 10, 0, 4, 4, '#ffd966');
    px(ctx, ox, oy, u, 17, 0, 3, 5, '#f5c156');
  }

  if (isAttack) {
    ctx.strokeStyle = 'rgba(255, 100, 110, 0.88)';
    ctx.lineWidth = Math.max(2, u * 1.6);
    ctx.beginPath();
    ctx.arc(ox + size * 0.25, oy + size * 0.5, size * 0.42, Math.PI * 0.6, Math.PI * 1.4);
    ctx.stroke();
  }

  if (options?.flash) {
    ctx.fillStyle = 'rgba(255, 90, 90, 0.72)';
    ctx.fillRect(ox + u * pad, oy + u * (pad + 2), u * (24 - pad * 2), u * (18 - pad));
  }

  const barW = Math.max(16, size - 8);
  ctx.fillStyle = '#09070f';
  ctx.fillRect(x + 4, y + 1, barW, 4);
  ctx.fillStyle = isBoss ? '#f5c156' : '#e05263';
  ctx.fillRect(x + 4, y + 1, Math.max(2, Math.floor(barW * hpRatio)), 4);
  ctx.restore();
}

export function drawProjectileVfx(
  ctx: CanvasRenderingContext2D,
  fromPx: number,
  fromPy: number,
  toPx: number,
  toPy: number,
  t: number,
  tileSize: number,
  vfxKind?: CombatVfxKind,
): void {
  const prog = Math.min(1, t * 1.45);
  const bx = fromPx + (toPx - fromPx) * prog;
  const by = fromPy + (toPy - fromPy) * prog;
  const dx = toPx - fromPx;
  const dy = toPy - fromPy;
  const angle = Math.atan2(dy, dx);
  const s = Math.max(4, Math.floor(tileSize * 0.14));

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(angle);

  if (vfxKind === 'arrow') {
    ctx.fillStyle = '#d9b382';
    ctx.fillRect(-s * 2.2, -1, s * 3.4, 3);
    ctx.fillStyle = '#f2f5ff';
    ctx.fillRect(s * 0.9, -3, s * 0.9, 6);
    ctx.fillStyle = '#ff6d6d';
    ctx.fillRect(-s * 2.6, -3, s * 0.7, 6);
  } else if (vfxKind === 'fire') {
    ctx.fillStyle = 'rgba(255, 87, 34, 0.55)';
    ctx.fillRect(-s * 2.2, -s * 0.9, s * 2.2, s * 1.8);
    ctx.fillStyle = '#ff9800';
    ctx.fillRect(-s * 0.9, -s, s * 2, s * 2);
    ctx.fillStyle = '#fff59d';
    ctx.fillRect(-s * 0.2, -s * 0.5, s, s);
  } else if (vfxKind === 'ice') {
    ctx.fillStyle = 'rgba(130, 220, 255, 0.55)';
    ctx.fillRect(-s * 2, -s * 0.5, s * 2, s);
    ctx.fillStyle = '#6ad4ff';
    ctx.fillRect(-s * 0.8, -s * 0.9, s * 2.1, s * 1.8);
    ctx.fillStyle = '#eefaff';
    ctx.fillRect(s * 0.2, -s * 0.4, s, s * 0.8);
  } else if (vfxKind === 'holy') {
    ctx.fillStyle = 'rgba(255, 224, 102, 0.5)';
    ctx.fillRect(-s * 2.5, -s * 0.6, s * 3.5, s * 1.2);
    ctx.fillStyle = '#ffe57f';
    ctx.fillRect(-s * 0.4, -s * 0.9, s * 1.8, s * 1.8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, -s * 0.4, s, s * 0.8);
  } else {
    // Arcane bolt default
    ctx.fillStyle = 'rgba(160, 105, 255, 0.5)';
    ctx.fillRect(-s * 2.2, -s * 0.7, s * 2.4, s * 1.4);
    ctx.fillStyle = '#b388ff';
    ctx.fillRect(-s * 0.8, -s * 0.9, s * 1.8, s * 1.8);
    ctx.fillStyle = '#f3e5f5';
    ctx.fillRect(-s * 0.2, -s * 0.4, s * 0.9, s * 0.8);
  }
  ctx.restore();
}

export function drawMeleeCleaveVfx(
  ctx: CanvasRenderingContext2D,
  targetPx: number,
  targetPy: number,
  tileSize: number,
  t: number,
  isCrit = false,
): void {
  const alpha = Math.max(0, 1 - t * 1.3);
  if (alpha <= 0) return;
  const r = tileSize * (0.38 + t * 0.25);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = isCrit ? '#ffd54f' : '#fff5d6';
  ctx.lineWidth = Math.max(3, Math.floor(tileSize * (isCrit ? 0.14 : 0.09)));
  ctx.beginPath();
  ctx.arc(targetPx, targetPy, r, -Math.PI * 0.75 + t * 0.5, Math.PI * 0.35 + t * 0.5);
  ctx.stroke();
  ctx.restore();
}

export function drawAoeBurstVfx(
  ctx: CanvasRenderingContext2D,
  tileCenters: Array<{ x: number; y: number }>,
  tileSize: number,
  t: number,
  vfxKind?: CombatVfxKind,
): void {
  const alpha = Math.max(0, 1 - t * 1.1);
  if (alpha <= 0) return;
  const fill =
    vfxKind === 'ice'
      ? 'rgba(110, 215, 255, 0.34)'
      : vfxKind === 'fire'
        ? 'rgba(255, 112, 48, 0.38)'
        : 'rgba(180, 120, 255, 0.34)';
  const stroke =
    vfxKind === 'ice' ? '#ccf4ff' : vfxKind === 'fire' ? '#ffd54f' : '#e1bee7';
  const pad = Math.max(2, Math.floor(tileSize * (0.14 - t * 0.08)));

  ctx.save();
  ctx.globalAlpha = alpha;
  for (const c of tileCenters) {
    const left = Math.floor(c.x - tileSize / 2 + pad);
    const top = Math.floor(c.y - tileSize / 2 + pad);
    const side = Math.max(4, Math.floor(tileSize - pad * 2));
    ctx.fillStyle = fill;
    ctx.fillRect(left, top, side, side);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, side, side);
  }
  ctx.restore();
}

export function drawHealBeamVfx(
  ctx: CanvasRenderingContext2D,
  targetPx: number,
  targetPy: number,
  tileSize: number,
  t: number,
): void {
  const alpha = Math.max(0, 1 - t * 1.05);
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const beamW = Math.max(10, Math.floor(tileSize * 0.52 * (1 - t * 0.25)));
  const beamH = tileSize * 2.4;
  ctx.fillStyle = 'rgba(105, 240, 174, 0.38)';
  ctx.fillRect(Math.floor(targetPx - beamW / 2), Math.floor(targetPy - beamH * 0.72), beamW, beamH);
  // Rising pixel sparkles
  for (let i = 0; i < 6; i++) {
    const sx = Math.floor(targetPx + Math.sin(i * 2.1 + t * 5) * tileSize * 0.32);
    const sy = Math.floor(targetPy + tileSize * 0.3 - ((t * 1.2 + i * 0.17) % 1) * tileSize * 1.5);
    ctx.fillStyle = i % 2 === 0 ? '#b9f6ca' : '#ffe57f';
    ctx.fillRect(sx, sy, 4, 4);
  }
  ctx.restore();
}

export function drawDeathDissolveVfx(
  ctx: CanvasRenderingContext2D,
  targetPx: number,
  targetPy: number,
  tileSize: number,
  t: number,
  color = '#ff707f',
): void {
  const alpha = Math.max(0, 1 - t);
  if (alpha <= 0) return;
  const count = 18;
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.3;
    const speed = 0.25 + ((i * 7) % 11) / 14;
    const dist = t * tileSize * speed * 1.4;
    const sx = Math.floor(targetPx + Math.cos(angle) * dist);
    const sy = Math.floor(targetPy + Math.sin(angle) * dist - t * tileSize * 0.55);
    const sq = Math.max(2, Math.floor((tileSize / 12) * (1 - t * 0.45)));
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? color : '#ffd561';
    ctx.fillRect(sx, sy, sq, sq);
  }
  ctx.restore();
}

export interface RuneFlashMetrics {
  alpha: number;
  scale: number;
  ringRadiusFactor: number;
}

/** Pure lifecycle metrics for TV Rune Flash: scale-in (0..0.2), pulse hold (0.2..0.7), fade-out (0.7..1.0). */
export function computeRuneFlashMetrics(rawT: number): RuneFlashMetrics {
  const t = Math.max(0, Math.min(1, rawT));
  if (t < 0.2) {
    const p = t / 0.2;
    const easeOut = 1 - (1 - p) * (1 - p);
    return {
      alpha: easeOut,
      scale: 0.45 + easeOut * 0.55,
      ringRadiusFactor: 0.65 + easeOut * 0.45,
    };
  }
  if (t <= 0.7) {
    const p = (t - 0.2) / 0.5;
    const pulse = Math.sin(p * Math.PI * 2) * 0.04;
    return {
      alpha: 0.96,
      scale: 1 + pulse,
      ringRadiusFactor: 1.1 + p * 0.2,
    };
  }
  const p = (t - 0.7) / 0.3;
  return {
    alpha: Math.max(0, 1 - p),
    scale: 1 + p * 0.18,
    ringRadiusFactor: 1.3 + p * 0.35,
  };
}

/** Renders the active skill's unique glowing vector Rune sigil + title across the TV canvas. */
export function drawRuneFlashOverlay(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  t: number,
  abilityId: string,
  runeName?: string,
): void {
  const metrics = computeRuneFlashMetrics(t);
  if (metrics.alpha <= 0.01) return;
  const glyph = getRuneGlyph(abilityId);
  const drawSize = size * metrics.scale;
  const half = drawSize / 2;
  const unit = drawSize / 100;

  ctx.save();
  ctx.globalAlpha = metrics.alpha;

  // Soft dark radial halo for strong TV legibility
  const halo = ctx.createRadialGradient(cx, cy, drawSize * 0.1, cx, cy, drawSize * 0.9);
  halo.addColorStop(0, 'rgba(10, 8, 22, 0.72)');
  halo.addColorStop(0.55, glyph.glowColor.replace(/[\d.]+\)$/, '0.28)'));
  halo.addColorStop(1, 'rgba(10, 8, 22, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, drawSize * 0.9, 0, Math.PI * 2);
  ctx.fill();

  // Outer arcane pulse ring
  ctx.strokeStyle = glyph.color;
  ctx.lineWidth = Math.max(2, unit * 2.4);
  ctx.globalAlpha = metrics.alpha * 0.72;
  ctx.beginPath();
  ctx.arc(cx, cy, half * metrics.ringRadiusFactor, 0, Math.PI * 2);
  ctx.stroke();

  // Unique Rune vector sigil strokes
  ctx.globalAlpha = metrics.alpha;
  ctx.translate(cx - half, cy - half);
  ctx.shadowColor = glyph.glowColor;
  ctx.shadowBlur = Math.max(12, unit * 14);
  ctx.strokeStyle = glyph.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (glyph.polygon) {
    ctx.lineWidth = Math.max(3, unit * 5.2);
    ctx.beginPath();
    glyph.polygon.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x * unit, y * unit);
      else ctx.lineTo(x * unit, y * unit);
    });
    ctx.closePath();
    ctx.stroke();
  }
  if (glyph.circles) {
    ctx.lineWidth = Math.max(3, unit * 5.2);
    for (const [ox, oy, r] of glyph.circles) {
      ctx.beginPath();
      ctx.arc(ox * unit, oy * unit, r * unit, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.lineWidth = Math.max(4, unit * 6.4);
  for (const [x1, y1, x2, y2] of glyph.lines) {
    ctx.beginPath();
    ctx.moveTo(x1 * unit, y1 * unit);
    ctx.lineTo(x2 * unit, y2 * unit);
    ctx.stroke();
  }

  // Crisp white inner core highlight on lines for flash pop
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = metrics.alpha * 0.65;
  ctx.lineWidth = Math.max(1.5, unit * 2);
  for (const [x1, y1, x2, y2] of glyph.lines) {
    ctx.beginPath();
    ctx.moveTo(x1 * unit, y1 * unit);
    ctx.lineTo(x2 * unit, y2 * unit);
    ctx.stroke();
  }

  ctx.restore();

  if (runeName) {
    ctx.save();
    ctx.globalAlpha = metrics.alpha;
    const fontSize = Math.max(18, Math.floor(size * 0.14));
    ctx.font = `900 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const textY = cy + half * 1.15 + fontSize;
    ctx.fillStyle = '#090710';
    ctx.fillText(runeName.toUpperCase(), cx + 2, textY + 2);
    ctx.fillStyle = glyph.color;
    ctx.shadowColor = glyph.glowColor;
    ctx.shadowBlur = 12;
    ctx.fillText(runeName.toUpperCase(), cx, textY);
    ctx.restore();
  }
}
