# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Multi-stage build for Dashboard SE 2026.
#
#   target `api`  →  Node 22 alpine + tsx, runs the Express API
#   target `web`  →  Caddy 2 alpine, serves the Vite SPA and reverse-proxies
#                    /api/* to the api service
#
# Build one or both:
#   docker build --target api -t dashboard-se-api .
#   docker build --target web -t dashboard-se-web .
# ─────────────────────────────────────────────────────────────────────────────

# ── base: pnpm-enabled node image used by every JS stage ─────────────────────
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate

# ── deps: install ALL dependencies (includes devDeps for building) ──────────
# esbuild has a postinstall that downloads its native binary; we keep it on.
FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm fetch \
 && pnpm install --frozen-lockfile

# ── web build: produce the static SPA ───────────────────────────────────────
FROM deps AS web-build
WORKDIR /app
COPY . .
RUN pnpm build

# ── api runtime: just node + production node_modules + server source ─────────
# We don't compile TypeScript. The project is small, the API runs under
# `tsx` (an ESM-aware runtime TypeScript loader) which we install as a prod
# dep. This avoids fragile tsc paths while keeping the runtime image tiny.
FROM node:22-alpine AS api
ENV NODE_ENV=production \
    PORT=4000
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate

# Install only production dependencies into a clean node_modules.
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm-prod,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --ignore-scripts

# Bring in the server source. seed.json and src/types.ts are NOT needed at
# runtime — the server reads the structure from the database, and any
# `@/types` imports are type-only and stripped by tsx.
COPY server ./server

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:4000/api/health" || exit 1
CMD ["node", "--import", "tsx", "server/index.ts"]

# ── web runtime: caddy + static SPA ─────────────────────────────────────────
FROM caddy:2-alpine AS web
WORKDIR /srv
COPY --from=web-build /app/dist /srv/dist
COPY Caddyfile /etc/caddy/Caddyfile
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:80/" >/dev/null || exit 1
