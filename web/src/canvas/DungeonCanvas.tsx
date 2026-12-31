import React, { useEffect, useRef } from 'react';
import {
  manhattanDistance,
  MONSTER_DEFS,
  tileKey,
  type ArenaBiomeId,
  type CharacterDoc,
  type CombatActionEvent,
  type CombatState,
  type DungeonRoom,
  type TileCoord,
} from '@dungeon/shared';
import { getBiomePalette } from './biomes.js';
import { canvasPointToTile, computeGridViewport } from './gridMath.js';
import {
  drawAoeBurstVfx,
  drawDeathDissolveVfx,
  drawDoorTile,
  drawEnemySprite,
  drawFloorTile,
  drawHealBeamVfx,
  drawHeroSprite,
  drawMeleeCleaveVfx,
  drawProjectileVfx,
  drawPropSprite,
  drawRuneFlashOverlay,
  drawWallTile,
} from './pixelSprites.js';

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  phase: number;
}

export interface ActiveActionAnim {
  event: CombatActionEvent;
  startedAt: number;
  endsAt: number;
}

export interface DungeonCanvasProps {
  mode: 'tv' | 'phone';
  room: DungeonRoom;
  biome?: ArenaBiomeId;
  characters: Record<string, CharacterDoc>;
  combat: CombatState | null;
  heroPositions?: Record<string, TileCoord>;
  activeAction?: ActiveActionAnim | null;
  focusTile?: TileCoord;
  reachableTiles?: TileCoord[];
  validTargetTiles?: TileCoord[];
  selectedMoveTile?: TileCoord | null;
  selectedTargetTile?: TileCoord | null;
  myUnitId?: string;
  onTileTap?: (tile: TileCoord) => void;
  width?: number;
  height?: number;
}

export const DungeonCanvas: React.FC<DungeonCanvasProps> = ({
  mode,
  room,
  biome,
  characters,
  combat,
  heroPositions,
  activeAction,
  focusTile,
  reachableTiles,
  validTargetTiles,
  selectedMoveTile,
  selectedTargetTile,
  myUnitId,
  onTileTap,
  width,
  height,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<{ biomeId: ArenaBiomeId; list: AmbientParticle[] } | null>(null);
  const palette = getBiomePalette(biome);
  const gridWidth = combat?.width ?? room.width;
  const gridHeight = combat?.height ?? room.height;
  const obstacles = combat?.obstacles ?? room.obstacles;

  const canvasW = width ?? (mode === 'tv' ? 1320 : 340);
  const canvasH = height ?? (mode === 'tv' ? 840 : 340);

  const viewport = computeGridViewport({
    mode,
    canvasWidth: canvasW,
    canvasHeight: canvasH,
    gridWidth,
    gridHeight,
    focusTile,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Seed pooled ambient particles deterministically per biome (<= 40)
    if (!particlesRef.current || particlesRef.current.biomeId !== palette.id) {
      const pCfg = palette.particle;
      const count = Math.min(40, pCfg.count);
      const list: AmbientParticle[] = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: ((i * 197 + 43) % Math.max(1, canvasW)),
          y: ((i * 131 + 19) % Math.max(1, canvasH)),
          vx: pCfg.vx * (0.65 + ((i * 13) % 7) * 0.1),
          vy: pCfg.vy * (0.65 + ((i * 17) % 7) * 0.1),
          color: pCfg.colors[i % pCfg.colors.length] ?? 'rgba(255,255,255,0.4)',
          size: pCfg.size,
          phase: i * 0.9,
        });
      }
      particlesRef.current = { biomeId: palette.id, list };
    }

    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (nowMs: number) => {
      const dt = Math.min(0.08, Math.max(0, (nowMs - lastTime) / 1000));
      lastTime = nowMs;

      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = palette.bgFill;
      ctx.fillRect(0, 0, canvasW, canvasH);

      const obstacleSet = new Set(obstacles.map((o) => tileKey(o.x, o.y)));
      const doorMap = new Map(room.doors.map((d) => [tileKey(d.x, d.y), d]));
      const reachableSet = new Set((reachableTiles ?? []).map((t) => tileKey(t.x, t.y)));
      const targetSet = new Set((validTargetTiles ?? []).map((t) => tileKey(t.x, t.y)));

      // Active animation progress (0..1)
      const anim = activeAction && nowMs < activeAction.endsAt ? activeAction : null;
      const animT = anim
        ? Math.min(1, Math.max(0, (nowMs - anim.startedAt) / Math.max(1, anim.endsAt - anim.startedAt)))
        : 0;

      // Subtle screen shake on Critical Hit or Boss Hit
      let screenShakeX = 0;
      let screenShakeY = 0;
      if (anim && anim.event.hit && animT < 0.6) {
        const actorUnit = combat?.units[anim.event.actorId];
        const isBossStrike = anim.event.kind === 'enemy_attack' && Boolean(actorUnit?.isBoss);
        if (anim.event.isCrit || isBossStrike) {
          const mag = (anim.event.isCrit ? 8 : 5) * (1 - animT / 0.6);
          screenShakeX = Math.round(Math.sin(animT * 75) * mag);
          screenShakeY = Math.round(Math.cos(animT * 62) * mag * 0.6);
        }
      }

      ctx.save();
      if (screenShakeX !== 0 || screenShakeY !== 0) {
        ctx.translate(screenShakeX, screenShakeY);
      }

      // 1. Base tiles, walls, doors
      for (let ry = 0; ry < viewport.visibleRows; ry++) {
        for (let rx = 0; rx < viewport.visibleCols; rx++) {
          const tx = viewport.originTileX + rx;
          const ty = viewport.originTileY + ry;
          const px = viewport.offsetX + rx * viewport.tileSize;
          const py = viewport.offsetY + ry * viewport.tileSize;
          const key = tileKey(tx, ty);

          const door = doorMap.get(key);
          if (door) {
            drawDoorTile(ctx, px, py, viewport.tileSize, door.label, palette);
          } else if (obstacleSet.has(key)) {
            drawWallTile(ctx, px, py, viewport.tileSize, palette);
          } else {
            drawFloorTile(ctx, px, py, viewport.tileSize, tx, ty, palette);
          }

          if (reachableSet.has(key)) {
            ctx.fillStyle = 'rgba(79, 163, 247, 0.25)';
            ctx.fillRect(px + 2, py + 2, viewport.tileSize - 4, viewport.tileSize - 4);
          }
          if (targetSet.has(key)) {
            ctx.strokeStyle = '#ff5d6c';
            ctx.lineWidth = 3;
            ctx.strokeRect(px + 3, py + 3, viewport.tileSize - 6, viewport.tileSize - 6);
          }
        }
      }

      // 2. Props (with biome torchlight halos + gold ring if adjacent to exploring hero)
      const focusHeroPos = !combat && focusTile ? focusTile : null;
      for (const prop of room.props) {
        if (
          prop.x < viewport.originTileX ||
          prop.x >= viewport.originTileX + viewport.visibleCols ||
          prop.y < viewport.originTileY ||
          prop.y >= viewport.originTileY + viewport.visibleRows
        ) {
          continue;
        }
        const px = viewport.offsetX + (prop.x - viewport.originTileX) * viewport.tileSize;
        const py = viewport.offsetY + (prop.y - viewport.originTileY) * viewport.tileSize;
        drawPropSprite(ctx, px, py, viewport.tileSize, prop, nowMs, palette);
        if (
          focusHeroPos &&
          !prop.interacted &&
          manhattanDistance(focusHeroPos, { x: prop.x, y: prop.y }) <= 1
        ) {
          ctx.strokeStyle = '#f5c156';
          ctx.lineWidth = 3;
          ctx.strokeRect(px + 2, py + 2, viewport.tileSize - 4, viewport.tileSize - 4);
        }
      }

      // 3. Active Initiative Unit Spotlight Ring
      if (combat?.activeUnitId) {
        const activeUnit = combat.units[combat.activeUnitId];
        if (
          activeUnit &&
          activeUnit.hp > 0 &&
          activeUnit.x >= viewport.originTileX &&
          activeUnit.x < viewport.originTileX + viewport.visibleCols &&
          activeUnit.y >= viewport.originTileY &&
          activeUnit.y < viewport.originTileY + viewport.visibleRows
        ) {
          const ax = viewport.offsetX + (activeUnit.x - viewport.originTileX) * viewport.tileSize;
          const ay = viewport.offsetY + (activeUnit.y - viewport.originTileY) * viewport.tileSize;
          ctx.fillStyle =
            activeUnit.kind === 'hero'
              ? 'rgba(245, 193, 86, 0.22)'
              : 'rgba(255, 93, 108, 0.24)';
          ctx.fillRect(ax + 1, ay + 1, viewport.tileSize - 2, viewport.tileSize - 2);
          ctx.strokeStyle = activeUnit.kind === 'hero' ? '#f5c156' : '#ff5d6c';
          ctx.lineWidth = 4;
          ctx.strokeRect(ax + 2, ay + 2, viewport.tileSize - 4, viewport.tileSize - 4);
        }
      }

      if (selectedMoveTile) {
        const px = viewport.offsetX + (selectedMoveTile.x - viewport.originTileX) * viewport.tileSize;
        const py = viewport.offsetY + (selectedMoveTile.y - viewport.originTileY) * viewport.tileSize;
        ctx.strokeStyle = '#4fa3f7';
        ctx.lineWidth = 4;
        ctx.strokeRect(px + 2, py + 2, viewport.tileSize - 4, viewport.tileSize - 4);
      }
      if (selectedTargetTile) {
        const px =
          viewport.offsetX + (selectedTargetTile.x - viewport.originTileX) * viewport.tileSize;
        const py =
          viewport.offsetY + (selectedTargetTile.y - viewport.originTileY) * viewport.tileSize;
        ctx.strokeStyle = '#f5c156';
        ctx.lineWidth = 4;
        ctx.strokeRect(px + 2, py + 2, viewport.tileSize - 4, viewport.tileSize - 4);
      }

      // 5. Units with animated pose, movement glide, hit flash & shake
      if (combat) {
        for (const unit of Object.values(combat.units)) {
          if (unit.kind === 'enemy' && unit.hp <= 0) {
            // Keep dying enemy briefly visible during hit flash!
            if (!(anim && anim.event.targetId === unit.id && anim.event.hit)) continue;
          }

          let drawTileX = unit.x;
          let drawTileY = unit.y;
          let hopPx = 0;

          if (
            anim &&
            anim.event.kind === 'move' &&
            anim.event.actorId === unit.id &&
            anim.event.from &&
            anim.event.to
          ) {
            const ease = 1 - Math.pow(1 - animT, 2);
            drawTileX = anim.event.from.x + (anim.event.to.x - anim.event.from.x) * ease;
            drawTileY = anim.event.from.y + (anim.event.to.y - anim.event.from.y) * ease;
            hopPx = Math.sin(animT * Math.PI) * viewport.tileSize * 0.22;
          }

          if (
            drawTileX < viewport.originTileX - 1 ||
            drawTileX >= viewport.originTileX + viewport.visibleCols + 1 ||
            drawTileY < viewport.originTileY - 1 ||
            drawTileY >= viewport.originTileY + viewport.visibleRows + 1
          ) {
            continue;
          }

          const isMoving =
            anim !== null && anim.event.kind === 'move' && anim.event.actorId === unit.id;
          const isDying =
            anim !== null &&
            anim.event.targetId === unit.id &&
            Boolean(anim.event.targetDefeated);
          const isAttacker =
            anim !== null &&
            anim.event.actorId === unit.id &&
            (anim.event.kind === 'attack' ||
              anim.event.kind === 'enemy_attack' ||
              anim.event.kind === 'ability');
          const isStruck =
            anim !== null && anim.event.targetId === unit.id && anim.event.hit === true;
          const flash = isStruck && animT < 0.45 && Math.floor(animT * 18) % 2 === 0;
          const shakeX = isStruck && animT < 0.55 ? Math.sin(animT * 45) * 6 : 0;

          const px = viewport.offsetX + (drawTileX - viewport.originTileX) * viewport.tileSize;
          const py = viewport.offsetY + (drawTileY - viewport.originTileY) * viewport.tileSize - hopPx;

          if (unit.kind === 'hero' && unit.classId) {
            drawHeroSprite(ctx, px, py, viewport.tileSize, unit.classId, unit.name, {
              isDowned: unit.isDowned,
              isDefending: unit.isDefending,
              hpRatio: unit.maxHp > 0 ? unit.hp / unit.maxHp : 0,
              pose: isAttacker ? 'attack' : 'idle',
              flash,
              shakeX,
              timeMs: nowMs,
              isMoving,
            });
          } else if (unit.kind === 'enemy' && unit.archetype) {
            drawEnemySprite(
              ctx,
              px,
              py,
              viewport.tileSize,
              unit.archetype,
              Boolean(unit.isBoss),
              unit.maxHp > 0 ? unit.hp / unit.maxHp : 0,
              {
                pose: isAttacker ? 'attack' : 'idle',
                flash,
                shakeX,
                timeMs: nowMs,
                isMoving,
                dissolveT: isDying ? animT : 0,
              },
            );
          }
        }

        // 6. Active Combat VFX (Projectiles, Cleave Arcs, AoE Rings, Heal Beams, Death Dissolve) & Popup
        if (anim) {
          const actor = combat.units[anim.event.actorId];
          const target = anim.event.targetId ? combat.units[anim.event.targetId] : actor;

          if (anim.event.aoeTiles && anim.event.aoeTiles.length > 0) {
            const centers = anim.event.aoeTiles.map((t) => ({
              x: viewport.offsetX + (t.x - viewport.originTileX + 0.5) * viewport.tileSize,
              y: viewport.offsetY + (t.y - viewport.originTileY + 0.5) * viewport.tileSize,
            }));
            drawAoeBurstVfx(ctx, centers, viewport.tileSize, animT, anim.event.vfxKind);
          }

          if (anim.event.kind === 'heal' && target) {
            const tx = viewport.offsetX + (target.x - viewport.originTileX + 0.5) * viewport.tileSize;
            const ty = viewport.offsetY + (target.y - viewport.originTileY + 0.5) * viewport.tileSize;
            drawHealBeamVfx(ctx, tx, ty, viewport.tileSize, animT);
          }

          if (
            actor &&
            target &&
            actor.id !== target.id &&
            (anim.event.kind === 'attack' ||
              anim.event.kind === 'enemy_attack' ||
              anim.event.kind === 'ability')
          ) {
            const ax = viewport.offsetX + (actor.x - viewport.originTileX + 0.5) * viewport.tileSize;
            const ay = viewport.offsetY + (actor.y - viewport.originTileY + 0.5) * viewport.tileSize;
            const tx = viewport.offsetX + (target.x - viewport.originTileX + 0.5) * viewport.tileSize;
            const ty = viewport.offsetY + (target.y - viewport.originTileY + 0.5) * viewport.tileSize;
            const vfxKind = anim.event.vfxKind;
            if (vfxKind === 'slash') {
              drawMeleeCleaveVfx(ctx, tx, ty, viewport.tileSize, animT, Boolean(anim.event.isCrit));
            } else {
              drawProjectileVfx(ctx, ax, ay, tx, ty, animT, viewport.tileSize, vfxKind);
            }
          }

          if (target && anim.event.targetDefeated) {
            const tx = viewport.offsetX + (target.x - viewport.originTileX + 0.5) * viewport.tileSize;
            const ty = viewport.offsetY + (target.y - viewport.originTileY + 0.5) * viewport.tileSize;
            drawDeathDissolveVfx(ctx, tx, ty, viewport.tileSize, animT, palette.torchOuter);
          }

          if (target && anim.event.kind !== 'move') {
            const fx =
              viewport.offsetX + (target.x - viewport.originTileX + 0.5) * viewport.tileSize;
            const fy =
              viewport.offsetY +
              (target.y - viewport.originTileY) * viewport.tileSize -
              animT * 34;
            ctx.font = `900 ${Math.max(14, Math.floor(viewport.tileSize * 0.34))}px ui-sans-serif, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillStyle = '#000000';
            ctx.fillText(anim.event.label, fx + 2, fy + 2);
            ctx.fillStyle = anim.event.heal
              ? '#46c88a'
              : anim.event.mpDelta
                ? '#4fa3f7'
                : anim.event.isCrit
                  ? '#ffd561'
                  : anim.event.hit === false
                    ? '#c5bcd9'
                    : '#ff5d6c';
            ctx.fillText(anim.event.label, fx, fy);
          }
        }
      } else {
        // Exploration mode: draw heroes at their live positions AND visible uncleared room monsters!
        Object.values(characters).forEach((char, idx) => {
          const spawn =
            heroPositions?.[char.id] ??
            room.heroSpawns[idx] ?? { x: 2 + (idx % 2), y: 3 + Math.floor(idx / 2) };
          if (
            spawn.x < viewport.originTileX ||
            spawn.x >= viewport.originTileX + viewport.visibleCols ||
            spawn.y < viewport.originTileY ||
            spawn.y >= viewport.originTileY + viewport.visibleRows
          ) {
            return;
          }
          const px = viewport.offsetX + (spawn.x - viewport.originTileX) * viewport.tileSize;
          const py = viewport.offsetY + (spawn.y - viewport.originTileY) * viewport.tileSize;
          drawHeroSprite(ctx, px, py, viewport.tileSize, char.classId, char.name, {
            isDowned: char.currentHp <= 0,
            hpRatio: char.maxHp > 0 ? char.currentHp / char.maxHp : 0,
            timeMs: nowMs,
          });
        });

        if (!room.cleared && room.monsterIds.length > 0) {
          room.monsterIds.forEach((mId, idx) => {
            const def = MONSTER_DEFS[mId] ?? MONSTER_DEFS['goblin_scout']!;
            const spawn =
              room.enemySpawns[idx] ?? {
                x: Math.max(1, room.width - 3 - (idx % 2)),
                y: Math.min(room.height - 2, 2 + idx),
              };
            if (
              spawn.x < viewport.originTileX ||
              spawn.x >= viewport.originTileX + viewport.visibleCols ||
              spawn.y < viewport.originTileY ||
              spawn.y >= viewport.originTileY + viewport.visibleRows
            ) {
              return;
            }
            const px = viewport.offsetX + (spawn.x - viewport.originTileX) * viewport.tileSize;
            const py = viewport.offsetY + (spawn.y - viewport.originTileY) * viewport.tileSize;
            drawEnemySprite(ctx, px, py, viewport.tileSize, def.archetype, Boolean(def.isBoss), 1, {
              timeMs: nowMs,
            });
          });
        }
      }

      ctx.restore();

      // 6.5 TV Rune Flash sigil overlay (works in BOTH combat AND exploration!)
      if (mode === 'tv' && anim && anim.event.abilityId) {
        drawRuneFlashOverlay(
          ctx,
          canvasW / 2,
          canvasH / 2 - 12,
          Math.min(canvasW, canvasH) * 0.34,
          animT,
          anim.event.abilityId,
          anim.event.runeName,
        );
      }

      // 7. Ambient biome particles (drifting dust, embers, snow, spores, starlight)
      const pList = particlesRef.current?.list ?? [];
      for (const p of pList) {
        p.x += p.vx * dt + Math.sin(nowMs * 0.001 + p.phase) * 4 * dt;
        p.y += p.vy * dt;
        if (p.x < 0) p.x += canvasW;
        if (p.x >= canvasW) p.x -= canvasW;
        if (p.y < 0) p.y += canvasH;
        if (p.y >= canvasH) p.y -= canvasH;
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.floor(p.x), Math.floor(p.y), p.size, p.size);
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    activeAction,
    canvasH,
    canvasW,
    characters,
    combat,
    focusTile,
    heroPositions,
    mode,
    myUnitId,
    obstacles,
    palette,
    reachableTiles,
    room,
    selectedMoveTile,
    selectedTargetTile,
    validTargetTiles,
    viewport,
  ]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onTileTap || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = canvasW / rect.width;
    const scaleY = canvasH / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;
    const tile = canvasPointToTile(px, py, viewport, gridWidth, gridHeight);
    if (tile) onTileTap(tile);
  };

  return (
    <canvas
      ref={canvasRef}
      width={canvasW}
      height={canvasH}
      onClick={handleClick}
      className="pixel-canvas"
      style={{
        width: '100%',
        height: 'auto',
        maxHeight: '100%',
        maxWidth: mode === 'tv' ? '100%' : `${canvasW}px`,
        borderRadius: 10,
      }}
    />
  );
};
