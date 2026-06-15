# Dashboard SE 2026 — Lebong

A small React + Vite dashboard for tracking FASIH progress during SE 2026 in
Kabupaten Lebong, backed by Postgres. The structure (kecamatan, PML, PPL, target)
is seeded from `src/data/seed.json`; daily realisation logs are entered through
the UI and stored in the database.

## Stack

- **Frontend:** React 19, Vite 8, Tailwind 4, shadcn/ui, Recharts
- **Backend:** Node + Express (TypeScript) on port 4000
- **Database:** PostgreSQL via Drizzle ORM

## Layout

```
server/
  db/
    client.ts            # drizzle + pg pool
    schema.ts            # tables: kecamatans, pmls, ppls, daily_logs, settings
    migrations/          # generated SQL migrations
  routes/
    seed.ts              # GET /api/seed, /api/seed/logs (+ POST/bulk/DELETE)
    settings.ts          # GET/PUT /api/settings
  scripts/seed.ts        # idempotent seeder (reads src/data/seed.json)
  env.ts                 # DATABASE_URL / PORT / CORS_ORIGIN
  index.ts               # express app
src/
  data/seed.json         # source of truth for structure
  lib/store.ts           # frontend store, now backed by the API
drizzle.config.ts
```

## One-time setup

1. **Create the database on Coolify** (or any Postgres) and copy the
   connection string. You can keep `?sslmode=require` as-is; the server and
   Drizzle Kit will automatically append `uselibpqcompat=true` so the private
   CA on Coolify doesn't cause TLS verification errors. If you switch to a
   public CA, set `DB_SSL_REJECT_UNAUTHORIZED=true` to re-enable strict
   verification.

2. **Copy env template and fill in your DB URL:**

   ```bash
   cp .env.example .env
   # edit .env → set DATABASE_URL
   ```

3. **Install dependencies & apply the schema:**

   ```bash
   pnpm install
   pnpm db:migrate     # runs server/db/migrations/*.sql against your DB
   ```

4. **Seed the structure from `src/data/seed.json`** (idempotent — safe to re-run):

   ```bash
   pnpm db:seed
   ```

   The seeder upserts kecamatans / pmls / ppls and creates the singleton
   `settings` row. Existing `daily_logs` are never touched.

5. **Start the dev environment** (Vite + API together):

   ```bash
   pnpm dev
   ```

   - Web: <http://localhost:5173>
   - API: <http://localhost:4000>
   - Vite proxies `/api/*` to the API server.

## Available scripts

| Script             | Description                                              |
| ------------------ | -------------------------------------------------------- |
| `pnpm dev`         | Run web + API together (`concurrently`)                  |
| `pnpm dev:web`     | Vite only                                                |
| `pnpm dev:server`  | API only (with `tsx watch`)                              |
| `pnpm server`      | API only, no watch                                       |
| `pnpm build`       | Type-check both projects and build the frontend          |
| `pnpm typecheck`   | `tsc --noEmit` over both projects                        |
| `pnpm lint`        | ESLint                                                   |
| `pnpm db:generate` | Generate a new SQL migration from `server/db/schema.ts`  |
| `pnpm db:migrate`  | Apply pending migrations                                  |
| `pnpm db:push`     | Push the schema directly (no migration file)             |
| `pnpm db:seed`     | Idempotent seeder (kecamatan/pml/ppl from `seed.json`)   |
| `pnpm db:studio`   | Open Drizzle Studio                                      |

## API

- `GET    /api/health` — liveness probe
- `GET    /api/seed` — full structure (`Kecamatan[]`)
- `GET    /api/seed/logs` — all daily logs (filter with `?pplId=`, `?date=`, `?kec=`)
- `POST   /api/seed/logs` — upsert one log; `amount: 0` deletes
- `POST   /api/seed/logs/bulk` — bulk upsert/delete for a day
- `DELETE /api/seed/logs/:pplId/:date` — delete one log
- `DELETE /api/seed/logs` — wipe all logs
- `GET    /api/settings` — singleton settings (dailyPct, censusStart, censusEnd)
- `PUT    /api/settings` — update one or more fields

## Coolify deployment (Docker)

The repo ships with a multi-stage `Dockerfile` and `docker-compose.yml` that
build two services from a single image:

- `web` — static SPA built with Vite, served by Caddy 2 (~30 MB).
- `api` — Express API running under Node 22 + `tsx` (~150 MB, no TS compile).

A `Caddyfile` reverse-proxies `/api/*` from `web` to `api` so the frontend can
call `/api/...` same-origin.

### One-time on Coolify

1. Create a new **Docker Compose** resource in Coolify and point it at this
   repo (or upload the `docker-compose.yml`).
2. In the resource's **Environment Variables**, set:
   - `DATABASE_URL` — connection string to your existing Postgres
     (e.g. `postgres://user:pass@db-host:5432/dashboard_se?sslmode=require`).
   - `CORS_ORIGIN` — the public URL of the `web` service, or `*` to allow all.
3. Map the `web` service's `80` to a public domain in Coolify's "Domains" tab.
   Coolify's Traefik will terminate HTTPS in front of Caddy.

### First-time DB setup

The api container only **runs** the server. To apply migrations and seed the
structure, run the same scripts from your dev machine pointed at the prod
`DATABASE_URL`:

```bash
DATABASE_URL='postgres://user:pass@db-host:5432/dashboard_se?sslmode=require' \
  pnpm db:migrate
DATABASE_URL='postgres://user:pass@db-host:5432/dashboard_se?sslmode=require' \
  pnpm db:seed
```

`db:migrate` is idempotent; `db:seed` upserts kecamatan/PML/PPL and creates
the singleton settings row without touching existing `daily_logs`.

### Build only the image you need

```bash
docker build --target web -t dashboard-se-web .
docker build --target api -t dashboard-se-api .
```

### Local smoke test

```bash
DATABASE_URL=postgres://... CORS_ORIGIN='*' docker compose up --build
```

Then open <http://localhost:80>.
