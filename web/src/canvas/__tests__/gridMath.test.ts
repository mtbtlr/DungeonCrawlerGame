import { describe, expect, it } from 'vitest';
import { canvasPointToTile, computeGridViewport } from '../gridMath.js';

describe('Shared 2D Grid Viewport Math', () => {
  it('maps TV full room coordinates identically to tile coordinates', () => {
    const vp = computeGridViewport({
      mode: 'tv',
      canvasWidth: 1200,
      canvasHeight: 800,
      gridWidth: 12,
      gridHeight: 8,
    });
    expect(vp.originTileX).toBe(0);
    expect(vp.originTileY).toBe(0);
    expect(vp.tileSize).toBe(100);
    expect(canvasPointToTile(350, 250, vp, 12, 8)).toEqual({ x: 3, y: 2 });
    expect(canvasPointToTile(-10, 50, vp, 12, 8)).toBeNull();
  });

  it('centers zoomed phone mini-grid around hero and clamps to bounds', () => {
    const vp = computeGridViewport({
      mode: 'phone',
      canvasWidth: 350,
      canvasHeight: 350,
      gridWidth: 14,
      gridHeight: 10,
      focusTile: { x: 1, y: 5 },
    });
    expect(vp.visibleCols).toBe(7);
    expect(vp.originTileX).toBe(0);
    expect(vp.originTileY).toBe(2);
    expect(canvasPointToTile(55, 160, vp, 14, 10)).toEqual({ x: 1, y: 5 });
  });
});
