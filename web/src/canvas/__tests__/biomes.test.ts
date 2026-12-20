import { describe, expect, it } from 'vitest';
import { BiomeIdSchema } from '@dungeon/shared';
import { BIOME_PALETTES, getBiomePalette } from '../biomes.js';

describe('Biome Palettes', () => {
  it('defines palettes for all 5 biomes with particle count capped <= 40', () => {
    for (const biomeId of BiomeIdSchema.options) {
      const pal = BIOME_PALETTES[biomeId];
      expect(pal).toBeDefined();
      expect(pal.id).toBe(biomeId);
      expect(pal.particle.count).toBeGreaterThan(0);
      expect(pal.particle.count).toBeLessThanOrEqual(40);
      expect(pal.particle.colors.length).toBeGreaterThan(0);
    }
  });

  it('defaults safely to sunken_crypt when biome is omitted', () => {
    expect(getBiomePalette(undefined).id).toBe('sunken_crypt');
    expect(getBiomePalette('frozen_sanctum').id).toBe('frozen_sanctum');
    expect(getBiomePalette('lava_vault').particle.kind).toBe('ember');
  });
});
