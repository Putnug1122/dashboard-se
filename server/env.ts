import "dotenv/config"

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback
  if (!v || v.length === 0) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return v
}

/**
 * pg-connection-string v2.x treats sslmode=require|prefer|verify-ca as an
 * alias for verify-full, which fails against private-CA certs (e.g. Coolify).
 * Appending `uselibpqcompat=true` opts into the older libpq semantics where
 * `require` means "TLS, don't verify the cert". When `DB_SSL_REJECT_UNAUTHORIZED`
 * is set to `true`, we skip the rewrite and keep strict verification.
 */
function normalizeDatabaseUrl(raw: string): string {
  const wantVerify =
    (process.env.DB_SSL_REJECT_UNAUTHORIZED ?? "").toLowerCase() === "true"
  if (wantVerify) return raw
  try {
    const url = new URL(raw)
    if (url.searchParams.get("sslmode")?.toLowerCase() === "require") {
      if (!url.searchParams.has("uselibpqcompat")) {
        url.searchParams.set("uselibpqcompat", "true")
      }
      return url.toString()
    }
    return raw
  } catch {
    return raw
  }
}

function boolFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name]
  if (raw === undefined) return fallback
  return raw.toLowerCase() === "true" || raw === "1"
}

export const env = {
  DATABASE_URL: normalizeDatabaseUrl(required("DATABASE_URL")),
  PORT: Number(process.env.PORT ?? 4000),
  NODE_ENV: process.env.NODE_ENV ?? "development",
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  DB_SSL_REJECT_UNAUTHORIZED:
    (process.env.DB_SSL_REJECT_UNAUTHORIZED ?? "false").toLowerCase() ===
    "true",
  /**
   * Whether the anomali page should try to load the in-memory lookup
   * tables from `src/data/progress.json` and `src/data/datatable/`.
   *
   * On production deployments the source JSON folders are not shipped
   * (they're huge and refreshed separately by a local sync). Set this
   * to `false` (the default) to skip the file scan and boot with
   * empty lookups — the API still works, but officer names and
   * `nama_tercantum` fallbacks will be empty until the lookup data is
   * provided some other way.
   *
   * Set to `true` in dev when the data folders are present locally.
   */
  ANOMALI_LOOKUP_ENABLED: boolFlag("ANOMALI_LOOKUP_ENABLED", false),
}
