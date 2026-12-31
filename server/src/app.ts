import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import fastifyCors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { Server as SocketIOServer } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@dungeon/shared';
import type { AiDmProvider } from './ai/aiDmProvider.js';
import type { AuthVerifier } from './persistence/auth.js';
import type { DataStore } from './persistence/store.js';
import { RoomManager } from './game/roomManager.js';

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const defaultWebDist = path.resolve(serverDir, '../../web/dist');

export interface CreateAppDeps {
  store: DataStore;
  auth: AuthVerifier;
  ai: AiDmProvider;
  webDistPath?: string;
  originDelayMs?: number;
  actionDelayMs?: number;
}

export async function createApp(deps: CreateAppDeps) {
  const fastify = Fastify({ logger: false });
  await fastify.register(fastifyCors, { origin: true });

  fastify.get('/health', async () => {
    const base = { status: 'ok', service: 'runemasters' };
    if (deps.ai.getHealthInfo) {
      return { ...base, ai: await deps.ai.getHealthInfo() };
    }
    return base;
  });

  const webDist = deps.webDistPath ?? defaultWebDist;
  if (fs.existsSync(webDist)) {
    await fastify.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      wildcard: false,
    });
    fastify.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/socket.io') || req.url.startsWith('/health')) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(fastify.server, {
    cors: { origin: true, credentials: true },
    maxHttpBufferSize: 10 * 1024 * 1024, // 10MB for Push-to-Talk audio uploads
  });

  const roomManager = new RoomManager({
    io,
    store: deps.store,
    auth: deps.auth,
    ai: deps.ai,
    originDelayMs: deps.originDelayMs,
    actionDelayMs: deps.actionDelayMs,
  });

  io.on('connection', (socket) => {
    roomManager.attachSocket(socket);
  });

  return {
    fastify,
    io,
    roomManager,
    async close() {
      roomManager.cleanup();
      io.close();
      await fastify.close();
    },
  };
}
