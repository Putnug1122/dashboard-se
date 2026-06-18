import express from 'express'
import cors from 'cors'
import { env } from './env'
import { seedRouter } from './routes/seed'
import { settingsRouter } from './routes/settings'
import { authRouter } from './routes/auth'
import { adminRouter } from './routes/admin'
import { purgeExpiredSessions } from './auth'

const app = express()

app.use(cors({ origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',') }))
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, ts: new Date().toISOString() })
})

app.use('/api/seed', seedRouter)
app.use('/api/settings', settingsRouter)
app.use('/api/auth', authRouter)
app.use('/api/admin', adminRouter)

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[api error]', err)
  res.status(500).json({ error: err instanceof Error ? err.message : 'internal error' })
})

const port = env.PORT
app.listen(port, () => {
  console.log(`[api] listening on http://localhost:${port}`)
  void purgeExpiredSessions()
})
