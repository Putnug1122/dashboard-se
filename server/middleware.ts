import type { NextFunction, Request, Response } from 'express'
import { ADMIN_COOKIE, adminFromToken, getCookie } from './auth'
import type { AdminUser } from './db/schema'

export type AuthedRequest = Request & { admin?: AdminUser }

/** Gate an endpoint behind a valid admin session (HttpOnly cookie). */
export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = getCookie(req, ADMIN_COOKIE)
  const admin = await adminFromToken(token)
  if (!admin) {
    res.status(401).json({ error: 'Belum masuk.' })
    return
  }
  ;(req as AuthedRequest).admin = admin
  next()
}
