import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CLASS_LIST } from '@dungeon/shared';
import { getDefaultPortraitForClass, PRESET_PORTRAITS } from '../portraits.js';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(testDir, '../../../public');

describe('Pre-generated hero portrait catalog', () => {
  it('maps every entry to an existing non-empty image file in web/public', () => {
    expect(PRESET_PORTRAITS.length).toBeGreaterThanOrEqual(7);
    const seenIds = new Set<string>();
    for (const portrait of PRESET_PORTRAITS) {
      expect(seenIds.has(portrait.id)).toBe(false);
      seenIds.add(portrait.id);
      const diskPath = path.join(publicDir, portrait.src.replace(/^\/+/, ''));
      expect(fs.existsSync(diskPath), `Missing portrait file: ${diskPath}`).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(1000);
    }
  });

  it('provides a default portrait matching every playable class', () => {
    for (const cls of CLASS_LIST) {
      const src = getDefaultPortraitForClass(cls.id);
      const entry = PRESET_PORTRAITS.find((p) => p.src === src);
      expect(entry, `No portrait found for class ${cls.id}`).toBeDefined();
      expect(entry?.classId).toBe(cls.id);
    }
  });
});
