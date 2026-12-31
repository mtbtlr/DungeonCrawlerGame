import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { InMemoryStore } from './persistence/store.js';
import { FirestoreStore } from './persistence/firestoreStore.js';
import { DevAuthVerifier, FirebaseAuthVerifier } from './persistence/auth.js';
import { createAiDmProviderFromEnv } from './ai/providerFactory.js';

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
  const { provider: ai, config: aiConfig, warmup } = createAiDmProviderFromEnv(process.env);

  const app = await createApp({ store, auth, ai });
  await app.fastify.listen({ port, host });
  console.log(
    `[server] Rune Masters listening on http://${host}:${port} (store=${process.env.STORE_MODE ?? 'memory'}, auth=${process.env.AUTH_MODE ?? 'dev'}, aiMode=${aiMode}, llm=${aiConfig.llm}, llmFallback=${aiConfig.llmFallback}, tts=${aiConfig.tts}, stt=${aiConfig.stt}, aiNode=${aiConfig.aiNodeConfigured}, geminiKey=${Boolean(process.env.GEMINI_API_KEY)})`,
  );
  if (warmup) {
    console.log(
      `[server] Warming up local LLM (${aiConfig.localLlmModel}, num_ctx=${aiConfig.localLlmNumCtx})...`,
    );
    void warmup();
  }
}

main().catch((err) => {
  console.error('[server] fatal startup error:', err);
  process.exit(1);
});
