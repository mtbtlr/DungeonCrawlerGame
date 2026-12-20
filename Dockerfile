# Stage 1: Build shared, web, and server workspaces
FROM node:22-slim AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY web/package.json ./web/

RUN npm ci

COPY shared ./shared
COPY web ./web
COPY server ./server

RUN npm run build -w @dungeon/shared \
  && npm run build -w @dungeon/web \
  && npm run build -w @dungeon/server

# Stage 2: Minimal production runtime
FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY package.json package-lock.json* ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY web/package.json ./web/

RUN npm ci --omit=dev

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/web/dist ./web/dist

EXPOSE 8080
CMD ["node", "server/dist/index.js"]
