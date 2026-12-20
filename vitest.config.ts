import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@dungeon/shared': path.resolve(rootDir, 'shared/src/index.ts'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    include: ['shared/src/**/*.test.ts', 'server/src/**/*.test.ts', 'web/src/**/*.test.ts'],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
