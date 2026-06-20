import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { eq, lt } from "drizzle-orm"
import type { Request } from "express"
import { db } from "./db/client"
import { adminSessions, adminUsers, type AdminUser } from "./db/schema"

const SCRYPT_KEYLEN = 64
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const ADMIN_COOKIE = "admin_token"

/** Hash a plaintext password with a fresh random salt. */
export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = randomBytes(16).toString("hex")
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex")
  return { hash, salt }
}

/** Constant-time comparison so we don't leak timing info on bad logins. */
export function verifyPassword(
  password: string,
  hash: string,
  salt: string
): boolean {
  let candidate: Buffer
  try {
    candidate = scryptSync(password, salt, SCRYPT_KEYLEN)
  } catch {
    return false
  }
  const stored = Buffer.from(hash, "hex")
  if (candidate.length !== stored.length) return false
  return timingSafeEqual(candidate, stored)
}

/** Issue a new session token and persist it. */
export async function createSession(
  adminId: string
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("hex")
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)
  await db.insert(adminSessions).values({ token, adminId, expiresAt })
  return { token, expiresAt }
}

/** Look up the admin behind a token, or null if the session is invalid/expired. */
export async function adminFromToken(
  token: string | undefined
): Promise<AdminUser | null> {
  if (!token) return null
  const [session] = await db
    .select()
    .from(adminSessions)
    .where(eq(adminSessions.token, token))
  if (!session) return null
  if (session.expiresAt.getTime() < Date.now()) return null
  const [admin] = await db
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.id, session.adminId))
  return admin ?? null
}

/** Minimal cookie parser — avoids pulling in cookie-parser just for one header. */
function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {}
  const out: Record<string, string> = {}
  for (const part of header.split(";")) {
    const eq = part.indexOf("=")
    if (eq < 0) continue
    const k = part.slice(0, eq).trim()
    const v = part.slice(eq + 1).trim()
    if (!k) continue
    try {
      out[k] = decodeURIComponent(v)
    } catch {
      out[k] = v
    }
  }
  return out
}

/** Read a named cookie from the request header. */
export function getCookie(req: Request, name: string): string | undefined {
  return parseCookies(req.headers.cookie)[name]
}

/** Revoke a session token if one is supplied. */
export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return
  await db.delete(adminSessions).where(eq(adminSessions.token, token))
}

/** Drop every expired session row. Cheap maintenance; safe to ignore failures. */
export async function purgeExpiredSessions(): Promise<void> {
  try {
    await db
      .delete(adminSessions)
      .where(lt(adminSessions.expiresAt, new Date()))
  } catch {
    /* best effort */
  }
}

export function publicAdmin(a: Pick<AdminUser, "id" | "email" | "name">) {
  return { id: a.id, email: a.email, name: a.name }
}
