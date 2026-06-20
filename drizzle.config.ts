import "dotenv/config"
import { defineConfig } from "drizzle-kit"

/**
 * pg-connection-string v2.x treats sslmode=require as an alias for verify-full,
 * which fails against private-CA certs (e.g. Coolify). Appending
 * `uselibpqcompat=true` opts into the older libpq semantics where `require`
 * means "TLS, don't verify the cert". Toggle with DB_SSL_REJECT_UNAUTHORIZED=true.
 */
function buildUrl(): string {
  const raw = process.env.DATABASE_URL
  if (!raw) throw new Error("DATABASE_URL is required")
  const wantVerify =
    (process.env.DB_SSL_REJECT_UNAUTHORIZED ?? "").toLowerCase() === "true"
  if (wantVerify) return raw
  try {
    const url = new URL(raw)
    if (url.searchParams.get("sslmode")?.toLowerCase() === "require") {
      if (!url.searchParams.has("uselibpqcompat")) {
        url.searchParams.set("uselibpqcompat", "true")
      }
    }
    return url.toString()
  } catch {
    return raw
  }
}

export default defineConfig({
  schema: "./server/db/schema.ts",
  out: "./server/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: buildUrl(),
  },
  strict: true,
  verbose: true,
})
