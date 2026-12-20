import React, { useEffect, useRef } from 'react';
import type { CharacterDoc, LobbyPlayer } from '@dungeon/shared';
import { drawHeroSprite } from './pixelSprites.js';

export interface TownCanvasProps {
  players: LobbyPlayer[];
  characters: Record<string, CharacterDoc>;
  innRested: boolean;
  selectedQuestTitle?: string | null;
  width?: number;
  height?: number;
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  text: string,
  bg: string,
  fg: string,
): void {
  ctx.font = 'bold 12px ui-sans-serif, sans-serif';
  const w = Math.max(54, Math.ceil(ctx.measureText(text).width) + 14);
  const h = 20;
  const x = Math.round(cx - w / 2);
  ctx.fillStyle = bg;
  ctx.fillRect(x, topY, w, h);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, topY, w, h);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, topY + h / 2 + 1);
}

/** Animated 2D pixel Town Square diorama for the TV Town Hub. */
export const TownCanvas: React.FC<TownCanvasProps> = ({
  players,
  characters,
  innRested,
  selectedQuestTitle,
  width = 1200,
  height = 360,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const renderFrame = (nowMs: number) => {
      ctx.imageSmoothingEnabled = false;

      // Twilight sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, height * 0.6);
      sky.addColorStop(0, '#0f0c24');
      sky.addColorStop(1, '#261838');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // Twinkling stars
      for (let i = 0; i < 38; i++) {
        const sx = (i * 197 + 31) % width;
        const sy = (i * 73 + 17) % Math.floor(height * 0.48);
        const blink = Math.sin(nowMs * 0.002 + i * 1.7) * 0.5 + 0.5;
        ctx.fillStyle = `rgba(255, 246, 210, ${0.25 + blink * 0.65})`;
        ctx.fillRect(sx, sy, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2);
      }

      // Crescent moon
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(width - 130, 34, 34, 34);
      ctx.fillStyle = '#18112d';
      ctx.fillRect(width - 120, 30, 30, 30);

      // Distant castle/ridge silhouettes
      ctx.fillStyle = '#171129';
      ctx.fillRect(0, 170, width, 70);
      ctx.fillRect(110, 140, 48, 36);
      ctx.fillRect(460, 132, 64, 44);
      ctx.fillRect(880, 145, 58, 35);

      // Cobblestone Town Plaza
      const groundY = 232;
      ctx.fillStyle = '#2f293c';
      ctx.fillRect(0, groundY, width, height - groundY);
      for (let row = 0; row < 6; row++) {
        const ry = groundY + row * 22;
        const offset = (row % 2) * 20;
        for (let col = -1; col < Math.ceil(width / 40) + 1; col++) {
          const rx = col * 40 + offset;
          ctx.fillStyle = (row + col) % 2 === 0 ? '#3a334a' : '#332d42';
          ctx.fillRect(rx + 2, ry + 2, 36, 18);
          ctx.fillStyle = '#473e5c';
          ctx.fillRect(rx + 2, ry + 2, 36, 2);
        }
      }

      const flicker = Math.sin(nowMs * 0.008) * 0.5 + 0.5;

      // ---- 1. Crimson Hearth Inn (Left) ----
      const innX = 80;
      const innY = 104;
      // Rising chimney smoke
      for (let s = 0; s < 5; s++) {
        const st = ((nowMs * 0.00045 + s * 0.2) % 1);
        const smX = Math.floor(innX + 188 + Math.sin(st * 6 + s) * 14);
        const smY = Math.floor(innY - 22 - st * 62);
        const smSize = Math.floor(10 + st * 14);
        ctx.fillStyle = `rgba(210, 200, 225, ${(1 - st) * 0.35})`;
        ctx.fillRect(smX, smY, smSize, smSize);
      }
      // Chimney
      ctx.fillStyle = '#4f435c';
      ctx.fillRect(innX + 180, innY - 18, 28, 42);
      // Timber roof
      ctx.fillStyle = '#7c1d2e';
      ctx.fillRect(innX - 16, innY + 26, 268, 28);
      ctx.fillRect(innX + 8, innY + 6, 220, 22);
      ctx.fillRect(innX + 36, innY - 10, 164, 18);
      // Stone walls
      ctx.fillStyle = '#4e3f3a';
      ctx.fillRect(innX, innY + 52, 236, 86);
      ctx.fillStyle = '#635049';
      ctx.fillRect(innX + 8, innY + 60, 220, 74);
      // Warm glowing windows
      const winColor = innRested ? '#ffe57f' : '#ffb84d';
      ctx.fillStyle = winColor;
      ctx.fillRect(innX + 26, innY + 74, 38, 30);
      ctx.fillRect(innX + 170, innY + 74, 38, 30);
      ctx.fillStyle = '#3b2822';
      ctx.fillRect(innX + 43, innY + 74, 4, 30);
      ctx.fillRect(innX + 26, innY + 87, 38, 4);
      ctx.fillRect(innX + 187, innY + 74, 4, 30);
      ctx.fillRect(innX + 170, innY + 87, 38, 4);
      // Door & hanging lantern
      ctx.fillStyle = '#6b3a1f';
      ctx.fillRect(innX + 96, innY + 84, 44, 54);
      ctx.fillStyle = '#f5c156';
      ctx.fillRect(innX + 130, innY + 110, 5, 5);
      // Lantern glow
      const lGrad = ctx.createRadialGradient(
        innX + 150,
        innY + 90,
        4,
        innX + 150,
        innY + 90,
        44 + flicker * 14,
      );
      lGrad.addColorStop(0, 'rgba(255, 195, 70, 0.55)');
      lGrad.addColorStop(1, 'rgba(255, 195, 70, 0)');
      ctx.fillStyle = lGrad;
      ctx.fillRect(innX + 92, innY + 32, 116, 116);
      ctx.fillStyle = '#ffd54f';
      ctx.fillRect(innX + 146, innY + 86, 8, 10);
      drawBadge(
        ctx,
        innX + 118,
        innY - 38,
        innRested ? 'INN • RESTED' : 'CRIMSON HEARTH INN',
        '#1b1326',
        innRested ? '#46c88a' : '#f5c156',
      );

      // ---- 2. Rune & Gear Market Stall (Center) ----
      const mktX = 485;
      const mktY = 148;
      // Posts
      ctx.fillStyle = '#613c1f';
      ctx.fillRect(mktX + 12, mktY + 26, 12, 68);
      ctx.fillRect(mktX + 196, mktY + 26, 12, 68);
      // Striped crimson/gold awning
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#b81d33' : '#f0be52';
        ctx.fillRect(mktX + i * 28, mktY, 28, 30);
        ctx.fillStyle = i % 2 === 0 ? '#8c1224' : '#c99b3a';
        ctx.fillRect(mktX + i * 28, mktY + 26, 28, 6);
      }
      // Counter
      ctx.fillStyle = '#5c381f';
      ctx.fillRect(mktX + 4, mktY + 62, 212, 32);
      ctx.fillStyle = '#875530';
      ctx.fillRect(mktX, mktY + 56, 220, 8);
      // Glowing potions & rune crystal
      ctx.fillStyle = '#ff5252';
      ctx.fillRect(mktX + 34, mktY + 42, 12, 14);
      ctx.fillStyle = '#4fa3f7';
      ctx.fillRect(mktX + 60, mktY + 42, 12, 14);
      ctx.fillStyle = '#46c88a';
      ctx.fillRect(mktX + 86, mktY + 42, 12, 14);
      ctx.fillStyle = '#b388ff';
      ctx.fillRect(mktX + 150, mktY + 34, 16, 22);
      ctx.fillStyle = '#f3e5f5';
      ctx.fillRect(mktX + 154, mktY + 38, 6, 8);
      // Market lantern glow
      const mGrad = ctx.createRadialGradient(
        mktX + 110,
        mktY + 36,
        4,
        mktX + 110,
        mktY + 36,
        36 + flicker * 10,
      );
      mGrad.addColorStop(0, 'rgba(255, 225, 130, 0.45)');
      mGrad.addColorStop(1, 'rgba(255, 225, 130, 0)');
      ctx.fillStyle = mGrad;
      ctx.fillRect(mktX + 60, mktY - 12, 100, 96);
      drawBadge(ctx, mktX + 110, mktY - 30, 'RUNE & GEAR MARKET', '#1b1326', '#f5c156');

      // ---- 3. Quest Board (Right) ----
      const qbX = 870;
      const qbY = 132;
      ctx.fillStyle = '#57361d';
      ctx.fillRect(qbX + 14, qbY + 62, 14, 48);
      ctx.fillRect(qbX + 186, qbY + 62, 14, 48);
      ctx.fillStyle = '#402614';
      ctx.fillRect(qbX, qbY, 214, 78);
      ctx.fillStyle = '#6e4526';
      ctx.fillRect(qbX + 8, qbY + 8, 198, 62);
      // Pinned parchment quest scrolls
      for (let i = 0; i < 3; i++) {
        const sx = qbX + 24 + i * 62;
        ctx.fillStyle = i === 1 ? '#fff2cc' : '#e6d3a3';
        ctx.fillRect(sx, qbY + 18, 42, 42);
        ctx.fillStyle = i === 1 ? '#e03e52' : '#c99b3a';
        ctx.fillRect(sx + 18, qbY + 14, 6, 6); // glowing pin
        ctx.fillStyle = '#5c4b36';
        ctx.fillRect(sx + 6, qbY + 28, 30, 3);
        ctx.fillRect(sx + 6, qbY + 36, 24, 3);
        ctx.fillRect(sx + 6, qbY + 44, 28, 3);
      }
      drawBadge(
        ctx,
        qbX + 107,
        qbY - 30,
        selectedQuestTitle ? `QUEST: ${selectedQuestTitle.slice(0, 22)}` : 'QUEST BOARD',
        '#1b1326',
        '#ff8a9b',
      );

      // ---- 4. Party Heroes standing in the plaza with live status badges ----
      const count = Math.max(1, players.length);
      const spacing = Math.min(180, Math.floor((width - 200) / count));
      const startX = Math.floor(width / 2 - ((players.length - 1) * spacing) / 2);

      players.forEach((p, idx) => {
        const char = p.characterId ? characters[p.characterId] : undefined;
        const cx = startX + idx * spacing;
        const spriteSize = 68;
        const sx = Math.floor(cx - spriteSize / 2);
        const sy = 256;

        if (char) {
          drawHeroSprite(ctx, sx, sy, spriteSize, char.classId, char.name, {
            isDowned: char.currentHp <= 0,
            hpRatio: char.maxHp > 0 ? char.currentHp / char.maxHp : 1,
            timeMs: nowMs + idx * 400,
          });
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(sx + 16, sy + 18, 36, 44);
        }

        const badgeText = !p.connected ? 'OFFLINE' : p.ready ? 'READY' : 'IN TOWN';
        const badgeColor = !p.connected ? '#ff5d6c' : p.ready ? '#46c88a' : '#f5c156';
        drawBadge(ctx, cx, sy - 26, badgeText, '#120e1c', badgeColor);
      });

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [characters, height, innRested, players, selectedQuestTitle, width]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="pixel-canvas"
      style={{
        width: '100%',
        height: 'auto',
        borderRadius: 12,
        border: '1px solid var(--border)',
      }}
    />
  );
};
