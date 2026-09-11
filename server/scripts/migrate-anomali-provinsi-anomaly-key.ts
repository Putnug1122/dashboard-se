/**
 * One-off migration: re-key `anomali_provinsi_tindak_lanjut` from
 * `assignment_id` (PK) to `(assignment_id, anomaly_id)` (composite PK).
 *
 * Why: the same assignment can appear in several "fatal-error" CSV files
 * (e.g. anomali44 and anomali45). Storing the "perbaiki" flag per
 * assignment only meant marking one anomaly fixed also flipped every
 * other anomaly the assignment appeared in. Keying by both columns lets
 * each anomaly be tracked independently.
 *
 * Data preservation: existing rows only store `assignment_id`, so we
 * resolve the anomaly from the CSV files on disk:
 *   - assignment appears in exactly ONE anomaly → keep the "perbaiki"
 *     flag and stamp its `anomaly_id`.
 *   - assignment appears in SEVERAL anomalies (or none) → drop the row,
 *     because we can't know which anomaly was actually fixed.
 *
 * Run with:
 *   pnpm tsx server/scripts/migrate-anomali-provinsi-anomaly-key.ts
 *
 * The script is idempotent: if `anomaly_id` already exists it exits.
 * Raw SQL is used throughout because the drizzle schema already
 * describes the NEW shape, which does not match the old table.
 */
import { readdir, readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"
import { sql } from "drizzle-orm"
import { db, pool } from "../db/client"

const __dirname = dirname(fileURLToPath(import.meta.url))
const CSV_DIR = resolve(__dirname, "../../src/data/fatal-error")

function deriveAnomalyId(filename: string): string {
  const base = filename.replace(/\.csv$/i, "")
  const m = base.match(/(?:^|_)(anomali\d+)$/i) ?? base.match(/^(anomali\d+)/i)
  return m ? m[1].toLowerCase() : base.toLowerCase()
}

async function buildAssignmentMap(): Promise<Map<string, Set<string>>> {
  const map = new Map<string, Set<string>>()
  const files = (await readdir(CSV_DIR)).filter((f) =>
    /anomali\d+\.csv$/i.test(f)
  )
  for (const file of files) {
    const anomalyId = deriveAnomalyId(file)
    const text = await readFile(resolve(CSV_DIR, file), "utf-8")
    const lines = text.split(/\r?\n/).filter(Boolean)
    for (let i = 1; i < lines.length; i++) {
      const id = lines[i].split(",")[0].trim()
      if (!id) continue
      let set = map.get(id)
      if (!set) {
        set = new Set()
        map.set(id, set)
      }
      set.add(anomalyId)
    }
  }
  return map
}

async function main() {
  const colCheck = await db.execute(sql`
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'anomali_provinsi_tindak_lanjut'
      AND column_name = 'anomaly_id'
  `)
  if ((colCheck.rowCount ?? 0) > 0) {
    console.log(
      "[migrate-anomali-provinsi-key] anomaly_id already exists — nothing to do"
    )
    return
  }

  const byAssignment = await buildAssignmentMap()

  const existing = await db.execute<{ assignment_id: string }>(sql`
    SELECT "assignment_id"
    FROM "anomali_provinsi_tindak_lanjut"
  `)

  const single: { assignmentId: string; anomalyId: string }[] = []
  const drop: string[] = []
  for (const row of existing.rows) {
    const set = byAssignment.get(row.assignment_id)
    if (set && set.size === 1) {
      single.push({
        assignmentId: row.assignment_id,
        anomalyId: [...set][0],
      })
    } else {
      drop.push(row.assignment_id)
    }
  }

  // Add the new column as nullable so we can backfill before enforcing.
  await db.execute(sql`
    ALTER TABLE "anomali_provinsi_tindak_lanjut"
    ADD COLUMN "anomaly_id" text
  `)

  for (const s of single) {
    await db.execute(sql`
      UPDATE "anomali_provinsi_tindak_lanjut"
      SET "anomaly_id" = ${s.anomalyId}
      WHERE "assignment_id" = ${s.assignmentId}
    `)
  }

  const CHUNK = 500
  for (let i = 0; i < drop.length; i += CHUNK) {
    const slice = drop.slice(i, i + CHUNK)
    await db.execute(sql`
      DELETE FROM "anomali_provinsi_tindak_lanjut"
      WHERE "assignment_id" IN (${sql.join(
        slice.map((id) => sql`${id}`),
        sql`, `
      )})
    `)
  }

  await db.execute(sql`
    ALTER TABLE "anomali_provinsi_tindak_lanjut"
    ALTER COLUMN "anomaly_id" SET NOT NULL
  `)

  const pk = await db.execute<{ constraint_name: string }>(sql`
    SELECT constraint_name
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'anomali_provinsi_tindak_lanjut'
      AND constraint_type = 'PRIMARY KEY'
  `)
  const pkName = pk.rows[0]?.constraint_name
  if (pkName) {
    await db.execute(sql`
      ALTER TABLE "anomali_provinsi_tindak_lanjut"
      DROP CONSTRAINT ${sql.raw(pkName)}
    `)
  }

  await db.execute(sql`
    ALTER TABLE "anomali_provinsi_tindak_lanjut"
    ADD CONSTRAINT "anomali_provinsi_tindak_lanjut_assignment_id_anomaly_id_pk"
    PRIMARY KEY ("assignment_id", "anomaly_id")
  `)

  console.log(
    `[migrate-anomali-provinsi-key] done · preserved=${single.length} single-anomaly perbaiki · dropped=${drop.length} ambiguous/unknown`
  )
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isMain) {
  main()
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[migrate-anomali-provinsi-key] failed", err)
      pool.end().finally(() => process.exit(1))
    })
}
