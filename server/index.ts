import express from "express"
import cors from "cors"
import { env } from "./env"
import { seedRouter } from "./routes/seed"
import { settingsRouter } from "./routes/settings"
import { authRouter } from "./routes/auth"
import { adminRouter } from "./routes/admin"
import { fasihGitHubRouter } from "./routes/fasih-github"
import { anomaliRouter } from "./routes/anomali"
import { anomaliProvinsiRouter } from "./routes/anomali-provinsi"
import { anomaliPertanianRouter } from "./routes/anomali-pertanian"
import { anomaliKetenagakerjaanRouter } from "./routes/anomali-ketenagakerjaan"
import { purgeExpiredSessions } from "./auth"
import { preloadAnomaliDatatable } from "./lib/anomali-datatable"

const app = express()

/**
 * The admin panel sends its session cookie cross-origin via `credentials:
 * 'include'`, so the API must explicitly opt in:
 *   - `credentials: true` → Access-Control-Allow-Credentials: true
 *   - a specific Origin in the response (no `*` allowed with credentials)
 *
 * `CORS_ORIGIN` is the comma-separated list of allowed frontend origins
 * (e.g. `https://monitoring.example.com`). When set to `*` we reflect the
 * request's `Origin` header so credentialed calls still pass.
 */
const allowedOrigins =
  env.CORS_ORIGIN === "*"
    ? true
    : env.CORS_ORIGIN.split(",")
        .map((s) => s.trim())
        .filter(Boolean)

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["content-type"],
    maxAge: 86400,
  })
)
app.use(express.json({ limit: "1mb" }))

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, ts: new Date().toISOString() })
})

app.use("/api/seed", seedRouter)
app.use("/api/settings", settingsRouter)
app.use("/api/auth", authRouter)
app.use("/api/admin", adminRouter)
app.use("/api/fasih/github", fasihGitHubRouter)
app.use("/api/anomali", anomaliRouter)
app.use("/api/anomali-provinsi", anomaliProvinsiRouter)
app.use("/api/anomali-pertanian", anomaliPertanianRouter)
app.use("/api/anomali-ketenagakerjaan", anomaliKetenagakerjaanRouter)

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error("[api error]", err)
    res
      .status(500)
      .json({ error: err instanceof Error ? err.message : "internal error" })
  }
)

const port = env.PORT
app.listen(port, () => {
  console.log(`[api] listening on http://localhost:${port}`)
  void purgeExpiredSessions()
  // Preload the in-memory datatable lookup. This is the only thing we
  // do at boot — the anomali sync is NOT auto-run, it has to be
  // triggered by an admin (or `pnpm db:sync-anomali`) so we don't keep
  // hammering the DB on every restart.
  void preloadAnomaliDatatable().catch((err) => {
    console.error("[api] anomali datatable preload failed", err)
  })
})
