/**
 * Idempotent seed script.
 *
 * Reads structure from src/data/seed.json and upserts into Postgres:
 *   - kecamatans (kec, target)
 *   - pmls         (id, kec, name, target)
 *   - ppls         (id, kec, pml, name, target)
 *   - settings     (singleton row with default values)
 *
 * Existing daily_logs are NOT touched.
 *
 * Run with: `pnpm db:seed`
 */
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"
import { db, pool } from "../db/client"
import { kecamatans, pmls, ppls, settings } from "../db/schema"
import { sql } from "drizzle-orm"
import type { Kecamatan as SeedKecamatan } from "../../src/types"

const __dirname = dirname(fileURLToPath(import.meta.url))
const SEED_PATH = resolve(__dirname, "../../src/data/seed.json")

function nowExpr() {
  return sql`now()`
}

async function loadSeed(): Promise<SeedKecamatan[]> {
  const raw = await readFile(SEED_PATH, "utf-8")
  return JSON.parse(raw) as SeedKecamatan[]
}

async function seedKecamatans(rows: SeedKecamatan[]) {
  for (const k of rows) {
    await db
      .insert(kecamatans)
      .values({ kec: k.kec, target: k.target })
      .onConflictDoUpdate({
        target: kecamatans.kec,
        set: { target: k.target, updatedAt: nowExpr() },
      })
  }
}

async function seedPmls(rows: SeedKecamatan[]) {
  for (const k of rows) {
    for (const p of k.pmls) {
      await db
        .insert(pmls)
        .values({
          id: `${k.kec}::${p.name}`,
          kec: k.kec,
          name: p.name,
          target: p.target,
        })
        .onConflictDoUpdate({
          target: pmls.id,
          set: { target: p.target, updatedAt: nowExpr() },
        })
    }
  }
}

async function seedPpls(rows: SeedKecamatan[]) {
  for (const k of rows) {
    for (const p of k.pmls) {
      for (const pp of p.ppls) {
        await db
          .insert(ppls)
          .values({
            id: `${k.kec}::${pp.name}`,
            kec: k.kec,
            pml: p.name,
            name: pp.name,
            target: pp.target,
          })
          .onConflictDoUpdate({
            target: ppls.id,
            set: { pml: p.name, target: pp.target, updatedAt: nowExpr() },
          })
      }
    }
  }
}

async function ensureSettings() {
  const defaults = {
    id: 1 as const,
    dailyPct: "0.015",
    censusStart: "2026-06-15",
    censusEnd: "2026-08-31",
  }
  await db
    .insert(settings)
    .values(defaults)
    .onConflictDoNothing({ target: settings.id })
}

export async function runSeed() {
  const seed = await loadSeed()
  console.log(`[seed] loaded ${seed.length} kecamatan from ${SEED_PATH}`)

  await seedKecamatans(seed)
  await seedPmls(seed)
  await seedPpls(seed)
  await ensureSettings()

  const totalKec = await db.execute<{ count: string }>(
    sql`select count(*)::text as count from kecamatans`
  )
  const totalPml = await db.execute<{ count: string }>(
    sql`select count(*)::text as count from pmls`
  )
  const totalPpl = await db.execute<{ count: string }>(
    sql`select count(*)::text as count from ppls`
  )

  console.log(
    `[seed] ok · kecamatans=${totalKec.rows[0]?.count} pmls=${totalPml.rows[0]?.count} ppls=${totalPpl.rows[0]?.count}`
  )
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isMain) {
  runSeed()
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[seed] failed", err)
      pool.end().finally(() => process.exit(1))
    })
}
