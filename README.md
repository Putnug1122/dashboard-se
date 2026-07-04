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

5. **(Optional) Create the admin login** used by the back-office:

   ```bash
   ADMIN_EMAIL=admin@lebong.go.id \
   ADMIN_PASSWORD='change-me-now' \
   ADMIN_NAME='Admin Lebong' \
     pnpm db:seed:admin
   ```

   Re-running the script rotates the password for the matching email. The
   admin panel lives at `#/admin` (hidden from the sidebar — no nav button).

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
| `pnpm db:seed:admin` | Create/rotate the admin login (`ADMIN_EMAIL`/`ADMIN_PASSWORD` env) |
| `pnpm db:sync-anomali` | Ingest `src/data/{keluarga,usaha}/*.json` into the DB (run locally, see "Keeping the Anomali page populated" below) |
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
- `POST   /api/auth/login` — admin login (email + password) → sets `admin_token` HttpOnly cookie
- `POST   /api/auth/logout` — clear the admin session
- `GET    /api/auth/me` — current admin (401 if not signed in)
- `GET    /api/admin/structure` — kecamatans + pmls (for admin form dropdowns)
- `GET    /api/admin/stats` — top-level counts (userCount, target, realised)
- `GET    /api/admin/users` — list PPLs (filter `?q=`, `?kec=`, `?pml=`)
- `GET    /api/admin/users/:id` — single PPL
- `POST   /api/admin/users` — create PPL `{kec, pml, name, target}`
- `PUT    /api/admin/users/:id` — update / replace (transfers daily logs on rename)
- `DELETE /api/admin/users/:id` — delete PPL and their daily logs

## Coolify deployment (Docker, subdomains)

The repo ships with a multi-stage `Dockerfile` and `docker-compose.yml` that
build two services from a single image. They are deployed on separate
subdomains, with the API enabling CORS for the frontend origin.

- `web` — static SPA built with Vite, served by Caddy 2 (~50 MB).
- `api` — Express API running under Node 22 + `tsx` (~210 MB, no TS compile).

Recommended layout:

| Service | Subdomain                | Container port | Notes                                          |
| ------- | ------------------------ | -------------- | ---------------------------------------------- |
| `web`   | `monitoring.example.com` | `80` (exposed) | Serves the SPA                                 |
| `api`   | `api.example.com`        | `4000` (exposed) | JSON API; CORS-allowed for `monitoring.…`    |

**No host port is bound by the compose file.** Coolify's Traefik (running in
front of every container) routes traffic to the right service by Host header,
so you can run hundreds of apps on the same VPS without `:80` collisions.
Just map a domain in Coolify's "Domains" tab — Traefik handles HTTPS and
the port mapping for you.

The frontend's API origin is **baked into the SPA at build time** via the
`VITE_API_BASE_URL` build arg (default `/api`, which means same-origin). For
subdomain deploys, set it to the **public** API URL, e.g.
`https://api.example.com/api`. Changing it later requires a rebuild.

### One-time on Coolify

1. Create a new **Docker Compose** resource in Coolify and point it at this
   repo (or upload the `docker-compose.yml`).
2. In the resource's **Environment Variables**, set:
   - `DATABASE_URL` — connection string to your existing Postgres
     (e.g. `postgres://user:pass@db-host:5432/dashboard_se?sslmode=require`).
   - `CORS_ORIGIN` — the **frontend** origin, e.g.
     `https://monitoring.example.com`. The API only accepts cross-origin
     requests from this host (or a comma-separated list, or `*` to allow
     all). Must match the SPA origin exactly (no trailing slash) — the
     admin panel uses credentialed cookies, which browsers refuse to send
     when the response uses a wildcard origin.
   - `VITE_API_BASE_URL` — the **public** URL of the API, e.g.
     `https://api.example.com/api`. Trailing `/api` is required.
3. Map domains in Coolify's **Domains** tab:
   - `web` service → `monitoring.example.com`
   - `api` service → `api.example.com`
   Coolify's Traefik terminates HTTPS in front of each container.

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

### Keeping the Anomali page populated (local sync)

The Anomali Data page reads from the Postgres database. The source
JSON dumps under `src/data/{keluarga,usaha,progress,datatable}/` are
**not shipped with the production image** (they're gitignored and the
Dockerfile only copies `server/` for the API). The flow is:

1. On your **local machine**, with the fresh JSON dumps in place, run
   the sync pointed at the production database:

   ```bash
   DATABASE_URL='postgres://user:pass@db-host:5432/dashboard_se?sslmode=require' \
     pnpm db:sync-anomali
   ```

   The sync is idempotent. The anomali table is the only thing it
   touches. Repeat it whenever the publisher pushes a new dump
   (typically every 2 days for the keluarga/usaha files).

2. The production API serves the anomali page straight from Postgres.
   No `progress.json` or datatable files are needed on the server —
   `nama_petugas` and `nama_tercantum` lookups are gated behind
   `ANOMALI_LOOKUP_ENABLED` (default `false` in production) and just
   stay empty, which is fine because the anomali rows already carry
   the resolved names baked in by the publisher.

3. If you ever need the in-memory lookups on the server (e.g. you want
   to surface the resolved `nama_tercantum` fallback for rows that
   shipped without one), set `ANOMALI_LOOKUP_ENABLED=true` on the API
   container **and** ship the source JSON files into the image. With
   the current Dockerfile, that means adding the folders to the `api`
   stage's `COPY`.

The `POST /api/anomali/sync` admin endpoint exists for convenience but
will fail on production because the source folders aren't there. The
preferred path is the local `pnpm db:sync-anomali` against the prod
`DATABASE_URL`.

### Build only the image you need

```bash
VITE_API_BASE_URL=https://api.example.com/api \
  docker build --target web -t dashboard-se-web .
docker build --target api -t dashboard-se-api .
```

### Local smoke test

Two origins on `localhost` (bind to non-privileged host ports to avoid `:80` collisions):

```bash
# Override the docker-compose port mappings for local testing
cat > docker-compose.local.yml <<'YAML'
services:
  api:
    ports: ["4000:4000"]
  web:
    ports: ["5173:80"]
YAML

DATABASE_URL=postgres://... \
CORS_ORIGIN='http://localhost:5173' \
VITE_API_BASE_URL='http://localhost:4000/api' \
  docker compose -f docker-compose.yml -f docker-compose.local.yml up --build
```

Then open <http://localhost:5173>. The built SPA in the web container calls
the API cross-origin to `http://localhost:4000`.
