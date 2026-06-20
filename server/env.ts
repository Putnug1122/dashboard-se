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

export const env = {
  DATABASE_URL: normalizeDatabaseUrl(required("DATABASE_URL")),
  PORT: Number(process.env.PORT ?? 4000),
  NODE_ENV: process.env.NODE_ENV ?? "development",
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  DB_SSL_REJECT_UNAUTHORIZED:
    (process.env.DB_SSL_REJECT_UNAUTHORIZED ?? "false").toLowerCase() ===
    "true",
}
