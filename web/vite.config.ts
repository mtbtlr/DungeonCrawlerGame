import { createLogger, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webDir = path.dirname(fileURLToPath(import.meta.url));

const logger = createLogger();
const originalError = logger.error.bind(logger);
const BENIGN_WS_PROXY_CODES = new Set(['ECONNABORTED', 'ECONNRESET', 'EPIPE']);
logger.error = (msg, options) => {
  const errCode = (options?.error as NodeJS.ErrnoException | undefined)?.code;
  if (msg.includes('ws proxy socket error') && errCode && BENIGN_WS_PROXY_CODES.has(errCode)) {
    return;
  }
  originalError(msg, options);
};

export default defineConfig({
  customLogger: logger,
  plugins: [react()],
  resolve: {
    alias: {
      '@dungeon/shared': path.resolve(webDir, '../shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/health': 'http://127.0.0.1:8080',
      '/socket.io': {
        target: 'http://127.0.0.1:8080',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
