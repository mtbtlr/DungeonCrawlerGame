import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { InMemoryStore } from './persistence/store.js';
import { FirestoreStore } from './persistence/firestoreStore.js';
import { DevAuthVerifier, FirebaseAuthVerifier } from './persistence/auth.js';
import { MockAiDmProvider } from './ai/mockAiProvider.js';
import { GeminiAiDmProvider } from './ai/geminiProvider.js';

function loadRootEnv(): void {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(dir, '../../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      if (typeof process.loadEnvFile === 'function') {
        process.loadEnvFile(envPath);
      }
      console.log(`[server] loaded environment from ${envPath}`);
      return;
    }
  }
}

async function main() {
  loadRootEnv();
  const port = Number(process.env.PORT ?? 8080);
  const host = process.env.HOST ?? '0.0.0.0';
  const aiMode = process.env.AI_MODE ?? 'mock';

  const store =
    process.env.STORE_MODE === 'firestore'
      ? FirestoreStore.fromDefaultApp()
      : new InMemoryStore();
  const auth =
    process.env.AUTH_MODE === 'firebase'
      ? new FirebaseAuthVerifier()
      : new DevAuthVerifier();
  const ai =
    aiMode === 'gemini'
      ? new GeminiAiDmProvider()
      : new MockAiDmProvider();

  const app = await createApp({ store, auth, ai });
  await app.fastify.listen({ port, host });
  console.log(
    `[server] RuneForged listening on http://${host}:${port} (store=${process.env.STORE_MODE ?? 'memory'}, auth=${process.env.AUTH_MODE ?? 'dev'}, ai=${aiMode}, geminiKey=${Boolean(process.env.GEMINI_API_KEY)})`,
  );
}

main().catch((err) => {
  console.error('[server] fatal startup error:', err);
  process.exit(1);
});
