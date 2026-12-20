import type { TileCoord } from '@dungeon/shared';

export interface GridViewport {
  tileSize: number;
  originTileX: number;
  originTileY: number;
  visibleCols: number;
  visibleRows: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Computes nearest-neighbor integer pixel layout for either the full `/tv` arena
 * or a zoomed hero-centered `/play` phone mini-grid.
 */
export function computeGridViewport(params: {
  mode: 'tv' | 'phone';
  canvasWidth: number;
  canvasHeight: number;
  gridWidth: number;
  gridHeight: number;
  focusTile?: TileCoord;
}): GridViewport {
  const { mode, canvasWidth, canvasHeight, gridWidth, gridHeight, focusTile } = params;

  if (mode === 'tv') {
    const tileSize = Math.max(
      16,
      Math.floor(Math.min(canvasWidth / gridWidth, canvasHeight / gridHeight)),
    );
    const totalW = tileSize * gridWidth;
    const totalH = tileSize * gridHeight;
    return {
      tileSize,
      originTileX: 0,
      originTileY: 0,
      visibleCols: gridWidth,
      visibleRows: gridHeight,
      offsetX: Math.floor((canvasWidth - totalW) / 2),
      offsetY: Math.floor((canvasHeight - totalH) / 2),
    };
  }

  // Phone zoomed mini-grid (~7x7 tiles around the hero, clamped cleanly to room bounds)
  const visibleCols = Math.min(gridWidth, 7);
  const visibleRows = Math.min(gridHeight, 7);
  const cx = focusTile?.x ?? Math.floor(gridWidth / 2);
  const cy = focusTile?.y ?? Math.floor(gridHeight / 2);

  const originTileX = Math.max(
    0,
    Math.min(gridWidth - visibleCols, cx - Math.floor(visibleCols / 2)),
  );
  const originTileY = Math.max(
    0,
    Math.min(gridHeight - visibleRows, cy - Math.floor(visibleRows / 2)),
  );
  const tileSize = Math.max(
    24,
    Math.floor(Math.min(canvasWidth / visibleCols, canvasHeight / visibleRows)),
  );
  const totalW = tileSize * visibleCols;
  const totalH = tileSize * visibleRows;

  return {
    tileSize,
    originTileX,
    originTileY,
    visibleCols,
    visibleRows,
    offsetX: Math.floor((canvasWidth - totalW) / 2),
    offsetY: Math.floor((canvasHeight - totalH) / 2),
  };
}

export function canvasPointToTile(
  pointX: number,
  pointY: number,
  viewport: GridViewport,
  gridWidth: number,
  gridHeight: number,
): TileCoord | null {
  const relX = pointX - viewport.offsetX;
  const relY = pointY - viewport.offsetY;
  if (relX < 0 || relY < 0) return null;
  const col = Math.floor(relX / viewport.tileSize);
  const row = Math.floor(relY / viewport.tileSize);
  if (col >= viewport.visibleCols || row >= viewport.visibleRows) return null;
  const tx = viewport.originTileX + col;
  const ty = viewport.originTileY + row;
  if (tx < 0 || ty < 0 || tx >= gridWidth || ty >= gridHeight) return null;
  return { x: tx, y: ty };
}
