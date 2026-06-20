import { Router } from "express"
import { z } from "zod"
import { env } from "../env"
import {
  ADMIN_COOKIE,
  adminFromToken,
  createSession,
  destroySession,
  getCookie,
  publicAdmin,
  verifyPassword,
} from "../auth"
import { db } from "../db/client"
import { adminUsers } from "../db/schema"
import { eq } from "drizzle-orm"

export const authRouter = Router()

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
})

authRouter.post("/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Email atau kata sandi tidak valid." })
    }
    const { email, password } = parsed.data

    const [admin] = await db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.email, email))

    // Same response shape for missing email vs wrong password so we don't leak
    // which addresses exist.
    const genericFail = () =>
      res.status(401).json({ error: "Email atau kata sandi salah." })

    if (!admin) return genericFail()
    if (!verifyPassword(password, admin.passwordHash, admin.passwordSalt)) {
      return genericFail()
    }

    const { token, expiresAt } = await createSession(admin.id)

    /**
     * In production the SPA is served from a different subdomain than the
     * API, so every fetch is cross-site. Browsers will only attach the
     * session cookie on cross-site POSTs when it has
     * `SameSite=None; Secure`, so we use that in production and fall back
     * to `Lax` for local dev (where both run on the same origin).
     */
    res.cookie(ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
      maxAge: SESSION_TTL_MS,
      path: "/",
    })

    res.json({ admin: publicAdmin(admin), expiresAt: expiresAt.toISOString() })
  } catch (err) {
    next(err)
  }
})

authRouter.post("/logout", async (req, res, next) => {
  try {
    const token = getCookie(req, ADMIN_COOKIE)
    await destroySession(token)
    res.clearCookie(ADMIN_COOKIE, {
      path: "/",
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
    })
    res.status(204).end()
  } catch (err) {
    next(err)
  }
})

authRouter.get("/me", async (req, res, next) => {
  try {
    const token = getCookie(req, ADMIN_COOKIE)
    const admin = await adminFromToken(token)
    if (!admin) return res.status(401).json({ error: "Belum masuk." })
    res.json({ admin: publicAdmin(admin) })
  } catch (err) {
    next(err)
  }
})
