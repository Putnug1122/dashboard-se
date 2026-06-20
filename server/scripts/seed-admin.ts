/**
 * Idempotent admin-user seeder.
 *
 * Reads ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME from the environment. If an
 * admin with ADMIN_EMAIL already exists, their password is rotated to the
 * supplied value. Run with: `pnpm db:seed:admin`.
 *
 * Example (local dev):
 *   ADMIN_EMAIL=admin@lebong.go.id \
 *   ADMIN_PASSWORD='change-me-now' \
 *   ADMIN_NAME='Admin Lebong' \
 *   pnpm db:seed:admin
 */
import { eq } from "drizzle-orm"
import { db, pool } from "../db/client"
import { adminUsers } from "../db/schema"
import { hashPassword } from "../auth"

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback
  if (!v) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return v
}

async function run() {
  const email = required("ADMIN_EMAIL", "admin@lebong.go.id")
    .trim()
    .toLowerCase()
  const password = required("ADMIN_PASSWORD")
  const name = (process.env.ADMIN_NAME ?? "Admin Lebong").trim() || "Admin"

  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.")
  }

  const { hash, salt } = hashPassword(password)

  const [existing] = await db
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.email, email))

  if (existing) {
    await db
      .update(adminUsers)
      .set({
        name,
        passwordHash: hash,
        passwordSalt: salt,
        updatedAt: new Date(),
      })
      .where(eq(adminUsers.id, existing.id))
    console.log(
      `[seed-admin] rotated password for ${email} (id=${existing.id})`
    )
  } else {
    const [inserted] = await db
      .insert(adminUsers)
      .values({ email, name, passwordHash: hash, passwordSalt: salt })
      .returning()
    console.log(`[seed-admin] created ${email} (id=${inserted?.id})`)
  }
}

const isMain = process.argv[1] && process.argv[1].endsWith("seed-admin.ts")
if (isMain) {
  run()
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[seed-admin] failed", err)
      pool.end().finally(() => process.exit(1))
    })
}

export { run as runSeedAdmin }
