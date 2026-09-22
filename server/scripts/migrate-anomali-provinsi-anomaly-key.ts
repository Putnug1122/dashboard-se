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
 * Resumable & idempotent: it only touches the parts that aren't done yet,
 * so it is safe to re-run after an interruption. "Done" is defined as the
 * composite primary key existing, NOT merely the column existing.
 *
 * Run with:
 *   pnpm tsx server/scripts/migrate-anomali-provinsi-anomaly-key.ts
 *
 * Raw SQL is used throughout because the drizzle schema already describes
 * the NEW shape, which does not match the (old) live table.
 */
import { readdir, readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"
import { sql } from "drizzle-orm"
import { db, pool } from "../db/client"

const __dirname = dirname(fileURLToPath(import.meta.url))
const CSV_DIR = resolve(__dirname, "../../src/data/fatal-error")

const TABLE = "anomali_provinsi_tindak_lanjut"
const COMPOSITE_PK = "anomali_provinsi_tindak_lanjut_assignment_id_anomaly_id_pk"
const CHUNK = 500

function deriveAnomalyId(filename: string): string {
  const base = filename.replace(/\.csv$/i, "")
  const m = base.match(/(?:^|_)(anomali\d+)$/i) ?? base.match(/^(anomali\d+)/i)
  return m ? m[1].toLowerCase() : base.toLowerCase()
}

async function columnExists(name: string): Promise<boolean> {
  const r = await db.execute(sql`
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = ${TABLE}
      AND column_name = ${name}
  `)
  return (r.rowCount ?? 0) > 0
}

async function constraintExists(name: string): Promise<boolean> {
  const r = await db.execute(sql`
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = ${TABLE}
      AND constraint_name = ${name}
  `)
  return (r.rowCount ?? 0) > 0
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
  if (await constraintExists(COMPOSITE_PK)) {
    console.log(
      `[migrate-anomali-provinsi-key] composite PK already present — nothing to do`
    )
    return
  }

  // 1. Ensure the column exists (nullable, so we can backfill).
  if (!(await columnExists("anomaly_id"))) {
    console.log("[migrate-anomali-provinsi-key] adding anomaly_id column…")
    await db.execute(sql`
      ALTER TABLE ${sql.raw(TABLE)} ADD COLUMN "anomaly_id" text
    `)
  }

  // 2. Backfill any rows still missing an anomaly_id (resumable: only
  //    touches NULL rows, so a partial previous run is picked up here).
  const byAssignment = await buildAssignmentMap()
  const existing = await db.execute<{ assignment_id: string }>(sql`
    SELECT "assignment_id"
    FROM ${sql.raw(TABLE)}
    WHERE "anomaly_id" IS NULL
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

  console.log(
    `[migrate-anomali-provinsi-key] ${existing.rows.length} row(s) to backfill · ${single.length} single-anomaly (keep) · ${drop.length} ambiguous (drop)`
  )

  for (let i = 0; i < single.length; i += CHUNK) {
    const slice = single.slice(i, i + CHUNK)
    const values = sql.join(
      slice.map((s) => sql`(${s.assignmentId}, ${s.anomalyId})`),
      sql`, `
    )
    await db.execute(sql`
      UPDATE ${sql.raw(TABLE)} AS t
      SET "anomaly_id" = v."anomaly_id"
      FROM (VALUES ${values}) AS v("assignment_id", "anomaly_id")
      WHERE t."assignment_id" = v."assignment_id"
    `)
  }

  for (let i = 0; i < drop.length; i += CHUNK) {
    const slice = drop.slice(i, i + CHUNK)
    await db.execute(sql`
      DELETE FROM ${sql.raw(TABLE)}
      WHERE "assignment_id" IN (${sql.join(
        slice.map((id) => sql`${id}`),
        sql`, `
      )})
    `)
  }

  // 3. Enforce NOT NULL now that every row has an anomaly_id.
  await db.execute(sql`
    ALTER TABLE ${sql.raw(TABLE)} ALTER COLUMN "anomaly_id" SET NOT NULL
  `)

  // 4. Drop the old single-column primary key (any PK that isn't ours).
  const pk = await db.execute<{ constraint_name: string }>(sql`
    SELECT constraint_name
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = ${TABLE}
      AND constraint_type = 'PRIMARY KEY'
  `)
  for (const r of pk.rows) {
    if (r.constraint_name !== COMPOSITE_PK) {
      await db.execute(sql`
        ALTER TABLE ${sql.raw(TABLE)} DROP CONSTRAINT ${sql.raw(r.constraint_name)}
      `)
    }
  }

  // 5. Add the composite primary key.
  await db.execute(sql`
    ALTER TABLE ${sql.raw(TABLE)}
    ADD CONSTRAINT ${sql.raw(COMPOSITE_PK)}
    PRIMARY KEY ("assignment_id", "anomaly_id")
  `)

  console.log(
    `[migrate-anomali-provinsi-key] done · preserved=${single.length} · dropped=${drop.length}`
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
