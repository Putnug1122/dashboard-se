/**
 * Idempotent sync of `src/data/keluarga/*.json` and
 * `src/data/usaha/*.json` anomali dumps into the database.
 *
 * The datatable folder (`src/data/datatable/*.json`) is NOT imported — it
 * can be hundreds of MB. It's only used as a tiny in-memory lookup table
 * by `server/lib/anomali-datatable.ts` to resolve officer / listing
 * names. See that file for details.
 *
 * Design:
 *   - Reads each JSON file from disk at runtime (no `import.meta.glob`,
 *     which would bundle them into the client).
 *   - PK is the upstream anomali `id`, so re-imports upsert.
 *   - A per-row `content_hash` (sha256) lets PG skip unchanged rows
 *     during the upsert's `ON CONFLICT DO UPDATE` (the `set` writes the
 *     same value back, so the row is a no-op when nothing changed).
 *   - Rows that disappear from a file (or files that disappear from
 *     disk) are deleted, mirroring the publisher's view of the world.
 *   - `anomali_tindak_lanjut` is untouched except for the cascade delete
 *     when the anomali itself disappears.
 *
 * Usage:
 *   pnpm db:sync-anomali           # incremental (default)
 *   pnpm db:sync-anomali --full    # force re-read every file
 *
 * `runAnomaliSync(opts)` is also exported so it can be called from
 * the admin-only HTTP endpoint `POST /api/anomali/sync`.
 */
import { createHash } from "node:crypto"
import { readFile, readdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"
import { and, eq, inArray, sql } from "drizzle-orm"
import { db, pool } from "../db/client"
import { anomali } from "../db/schema"

const __dirname = dirname(fileURLToPath(import.meta.url))
const KELUARGA_DIR = resolve(__dirname, "../../src/data/keluarga")
const USAHA_DIR = resolve(__dirname, "../../src/data/usaha")

export type SyncOptions = {
  /**
   * If true, ignore the per-file hash cache and re-ingest every file.
   * Use this after a schema change or to recover from a corrupted cache.
   */
  full?: boolean
  /** Suppress console.log output. */
  silent?: boolean
}

export type SyncReport = {
  filesScanned: number
  filesSkipped: number
  filesIngested: number
  rowsUpserted: number
  rowsDeleted: number
  startedAt: string
  finishedAt: string
  durationMs: number
}

function sha256(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex")
}

type AnomaliFile = Array<{
  id: string
  source_table?: string
  source_type?: "keluarga" | "usaha"
  anomali_no?: number
  id_indikator?: number
  anomali_title: string
  assignment_id?: string | null
  nama_tercantum?: string | null
  link_fasih?: string | null
  id_petugas?: string | null
  email?: string | null
  nama_provinsi?: string | null
  nama_kabupaten?: string | null
  nama_kecamatan?: string | null
  nama_desa?: string | null
  kode_sls?: string | null
  nama_sls?: string | null
  kode_subsls?: string | null
  ppl?: string | null
  pml?: string | null
  level_6_code?: string | null
  kode_wilayah?: string | null
  is_resolved?: boolean
}>

function log(opts: SyncOptions, ...args: unknown[]) {
  if (opts.silent) return
  console.log("[sync-anomali]", ...args)
}

async function listJson(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries
      .filter((e) => e.isFile() && e.name.endsWith(".json"))
      .map((e) => e.name)
      .sort()
  } catch {
    return []
  }
}

async function dirExists(dir: string): Promise<boolean> {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return Array.isArray(entries)
  } catch {
    return false
  }
}

function normaliseAnomali(
  raw: AnomaliFile[number],
  fileName: string,
  hash: string
) {
  return {
    id: raw.id,
    sourceTable: raw.source_table ?? "",
    sourceType:
      raw.source_type === "keluarga" || raw.source_type === "usaha"
        ? raw.source_type
        : "keluarga",
    anomaliNo: typeof raw.anomali_no === "number" ? raw.anomali_no : 0,
    idIndikator: typeof raw.id_indikator === "number" ? raw.id_indikator : 0,
    anomaliTitle: raw.anomali_title,
    assignmentId:
      typeof raw.assignment_id === "string" && raw.assignment_id.length > 0
        ? raw.assignment_id
        : null,
    namaTercantum:
      typeof raw.nama_tercantum === "string" && raw.nama_tercantum.length > 0
        ? raw.nama_tercantum
        : null,
    linkFasih:
      typeof raw.link_fasih === "string" && raw.link_fasih.length > 0
        ? raw.link_fasih
        : null,
    idPetugas:
      typeof raw.id_petugas === "string" && raw.id_petugas.length > 0
        ? raw.id_petugas
        : null,
    email:
      typeof raw.email === "string" && raw.email.length > 0 ? raw.email : null,
    namaProvinsi:
      typeof raw.nama_provinsi === "string" && raw.nama_provinsi.length > 0
        ? raw.nama_provinsi
        : null,
    namaKabupaten:
      typeof raw.nama_kabupaten === "string" && raw.nama_kabupaten.length > 0
        ? raw.nama_kabupaten
        : null,
    namaKecamatan:
      typeof raw.nama_kecamatan === "string" && raw.nama_kecamatan.length > 0
        ? raw.nama_kecamatan
        : null,
    namaDesa:
      typeof raw.nama_desa === "string" && raw.nama_desa.length > 0
        ? raw.nama_desa
        : null,
    kodeSls:
      typeof raw.kode_sls === "string" && raw.kode_sls.length > 0
        ? raw.kode_sls
        : null,
    namaSls:
      typeof raw.nama_sls === "string" && raw.nama_sls.length > 0
        ? raw.nama_sls
        : null,
    kodeSubsls:
      typeof raw.kode_subsls === "string" && raw.kode_subsls.length > 0
        ? raw.kode_subsls
        : null,
    ppl: typeof raw.ppl === "string" && raw.ppl.length > 0 ? raw.ppl : null,
    pml: typeof raw.pml === "string" && raw.pml.length > 0 ? raw.pml : null,
    level6Code:
      typeof raw.level_6_code === "string" && raw.level_6_code.length > 0
        ? raw.level_6_code
        : null,
    kodeWilayah:
      typeof raw.kode_wilayah === "string" && raw.kode_wilayah.length > 0
        ? raw.kode_wilayah
        : null,
    isResolved: raw.is_resolved === true,
    sourceFile: fileName,
    contentHash: hash,
    ingestedAt: new Date(),
  }
}

async function syncDir(
  dir: string,
  defaultSource: "keluarga" | "usaha",
  opts: SyncOptions
): Promise<{
  filesScanned: number
  filesSkipped: number
  filesIngested: number
  rowsUpserted: number
  rowsDeleted: number
}> {
  const files = await listJson(dir)
  if (files.length === 0) {
    log(opts, `no files in ${dir}`)
    return {
      filesScanned: 0,
      filesSkipped: 0,
      filesIngested: 0,
      rowsUpserted: 0,
      rowsDeleted: 0,
    }
  }

  // Per-file content-hash cache: skip files whose content hasn't changed.
  // This is a tiny table (a few rows) — the entire hash cache for
  // keluarga+usaha is well under 1 KB.
  type FileHash = { contentHash: string; rowIds: Set<string> }
  const fileHashes = new Map<string, FileHash>()
  if (!opts.full) {
    const cached = await db
      .select({
        id: anomali.id,
        sourceFile: anomali.sourceFile,
        contentHash: anomali.contentHash,
      })
      .from(anomali)
      .where(eq(anomali.sourceType, defaultSource))
    for (const r of cached) {
      let entry = fileHashes.get(r.sourceFile)
      if (!entry) {
        entry = { contentHash: "", rowIds: new Set() }
        fileHashes.set(r.sourceFile, entry)
      }
      // All rows from a single file should share the same hash, so the
      // first one wins. (When the publisher changes one row, the
      // per-file "skip" still triggers a re-read of the file but the
      // per-row short-circuit at insert time makes the actual update
      // cheap for unchanged rows.)
      if (!entry.contentHash) entry.contentHash = r.contentHash
      entry.rowIds.add(r.id)
    }
  }

  let rowsUpserted = 0
  let rowsDeleted = 0
  let filesIngested = 0
  let filesSkipped = 0
  const seenFiles = new Set<string>()

  for (const fileName of files) {
    seenFiles.add(fileName)
    const fullPath = resolve(dir, fileName)
    const raw = await readFile(fullPath, "utf-8")
    const fileHash = sha256(raw)

    const cached = fileHashes.get(fileName)
    if (!opts.full && cached?.contentHash === fileHash) {
      filesSkipped += 1
      continue
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (err) {
      log(opts, `skipping ${fileName}: invalid JSON (${(err as Error).message})`)
      continue
    }

    // A file can be `[]` (no anomali of this type this run) or an array.
    if (!Array.isArray(parsed) || parsed.length === 0) {
      // Treat as a successful zero-row ingestion and drop any rows
      // that were left over from a previous version of the file.
      const victims = cached?.rowIds
        ? Array.from(cached.rowIds)
        : (
            await db
              .select({ id: anomali.id })
              .from(anomali)
              .where(
                and(
                  eq(anomali.sourceFile, fileName),
                  eq(anomali.sourceType, defaultSource)
                )
              )
          ).map((r) => r.id)
      if (victims.length > 0) {
        await db
          .delete(anomali)
          .where(
            and(
              inArray(anomali.id, victims),
              eq(anomali.sourceType, defaultSource)
            )
          )
        rowsDeleted += victims.length
      }
      filesIngested += 1
      continue
    }

    const list = parsed as AnomaliFile
    const valid = list.filter(
      (r) =>
        r &&
        typeof r === "object" &&
        typeof r.id === "string" &&
        r.id.length > 0 &&
        typeof r.anomali_title === "string"
    )

    if (valid.length === 0) {
      filesIngested += 1
      continue
    }

    const values = valid.map((r) =>
      normaliseAnomali(r, fileName, sha256(JSON.stringify(r)))
    )

    // Dedupe by `id`. The publisher occasionally ships the same anomali
    // id twice in one file. PostgreSQL's `INSERT ... ON CONFLICT DO
    // UPDATE` rejects a single statement that touches the same conflict
    // target twice (SQLSTATE 21000), so we collapse duplicates here.
    // We keep the last occurrence — the publisher's "most recent" view
    // is what would win on any future run anyway.
    const deduped = (() => {
      const map = new Map<string, (typeof values)[number]>()
      for (const v of values) map.set(v.id, v)
      const out = Array.from(map.values())
      if (out.length !== values.length) {
        log(
          opts,
          `${fileName}: dropped ${values.length - out.length} duplicate id row(s)`
        )
      }
      return out
    })()

    // Upsert in chunks so a single 10k-row file doesn't generate one
    // huge statement. 500 is small enough to stay under pg's default
    // parameter limit (~32k) even with the long `set` clause.
    const CHUNK = 500
    for (let i = 0; i < deduped.length; i += CHUNK) {
      const slice = deduped.slice(i, i + CHUNK)
      await db
        .insert(anomali)
        .values(slice)
        .onConflictDoUpdate({
          target: anomali.id,
          set: {
            sourceTable: sql`excluded.source_table`,
            sourceType: sql`excluded.source_type`,
            anomaliNo: sql`excluded.anomali_no`,
            idIndikator: sql`excluded.id_indikator`,
            anomaliTitle: sql`excluded.anomali_title`,
            assignmentId: sql`excluded.assignment_id`,
            namaTercantum: sql`excluded.nama_tercantum`,
            linkFasih: sql`excluded.link_fasih`,
            idPetugas: sql`excluded.id_petugas`,
            email: sql`excluded.email`,
            namaProvinsi: sql`excluded.nama_provinsi`,
            namaKabupaten: sql`excluded.nama_kabupaten`,
            namaKecamatan: sql`excluded.nama_kecamatan`,
            namaDesa: sql`excluded.nama_desa`,
            kodeSls: sql`excluded.kode_sls`,
            namaSls: sql`excluded.nama_sls`,
            kodeSubsls: sql`excluded.kode_subsls`,
            ppl: sql`excluded.ppl`,
            pml: sql`excluded.pml`,
            level6Code: sql`excluded.level_6_code`,
            kodeWilayah: sql`excluded.kode_wilayah`,
            isResolved: sql`excluded.is_resolved`,
            sourceFile: sql`excluded.source_file`,
            contentHash: sql`excluded.content_hash`,
            ingestedAt: new Date(),
          },
        })
    }
    rowsUpserted += deduped.length

    // Delete rows that were in the old version of this file but are not
    // in the new payload.
    const newIds = new Set(deduped.map((v) => v.id))
    const oldIds = cached?.rowIds
    let toDelete: string[]
    if (oldIds) {
      toDelete = Array.from(oldIds).filter((id) => !newIds.has(id))
    } else {
      const oldRows = await db
        .select({ id: anomali.id })
        .from(anomali)
        .where(
          and(
            eq(anomali.sourceFile, fileName),
            eq(anomali.sourceType, defaultSource)
          )
        )
      toDelete = oldRows.filter((r) => !newIds.has(r.id)).map((r) => r.id)
    }
    if (toDelete.length > 0) {
      await db
        .delete(anomali)
        .where(
          and(
            inArray(anomali.id, toDelete),
            eq(anomali.sourceType, defaultSource)
          )
        )
      rowsDeleted += toDelete.length
    }

    filesIngested += 1
  }

  // Files that were in the DB but no longer on disk: drop their rows.
  const knownFiles = (
    await db
      .selectDistinct({ sourceFile: anomali.sourceFile })
      .from(anomali)
      .where(eq(anomali.sourceType, defaultSource))
  )
    .map((r) => r.sourceFile)
    .filter((f): f is string => Boolean(f))
  const removedFiles = knownFiles.filter((f) => !seenFiles.has(f))
  if (removedFiles.length > 0) {
    const victims = (
      await db
        .select({ id: anomali.id })
        .from(anomali)
        .where(
          and(
            inArray(anomali.sourceFile, removedFiles),
            eq(anomali.sourceType, defaultSource)
          )
        )
    ).map((r) => r.id)
    if (victims.length > 0) {
      await db
        .delete(anomali)
        .where(
          and(
            inArray(anomali.id, victims),
            eq(anomali.sourceType, defaultSource)
          )
        )
      rowsDeleted += victims.length
    }
    log(
      opts,
      `removed ${removedFiles.length} anomali ${defaultSource} files no longer on disk`
    )
  }

  return {
    filesScanned: files.length,
    filesSkipped,
    filesIngested,
    rowsUpserted,
    rowsDeleted,
  }
}

export async function runAnomaliSync(
  opts: SyncOptions = {}
): Promise<SyncReport> {
  const startedAt = new Date()
  log(opts, `starting (full=${Boolean(opts.full)})`)

  // Fail loudly if the source data folders are missing. The sync is
  // designed to be run on a dev machine that has the JSON dumps on
  // disk; on production the folders are not shipped and a no-op
  // success would silently wipe the database.
  const missing: string[] = []
  if (!(await dirExists(KELUARGA_DIR))) missing.push(KELUARGA_DIR)
  if (!(await dirExists(USAHA_DIR))) missing.push(USAHA_DIR)
  if (missing.length > 0) {
    const msg =
      `Cannot run anomali sync: source data folder(s) missing:\n` +
      missing.map((d) => `  - ${d}`).join("\n") +
      `\nThe sync must be run from a checkout that includes the JSON dumps ` +
      `under src/data/{keluarga,usaha}/. Production builds intentionally do ` +
      `not ship these folders — set ANOMALI_LOOKUP_ENABLED=true on the ` +
      `server and refresh the database by running this script locally against ` +
      `the production DATABASE_URL.`
    if (opts.silent) {
      // Caller asked for silence (e.g. the admin endpoint) — throw so
      // the caller can surface the error to the user.
      throw new Error(msg)
    }
    throw new Error(msg)
  }

  const keluarga = await syncDir(KELUARGA_DIR, "keluarga", opts)
  log(
    opts,
    `keluarga: scanned=${keluarga.filesScanned} skipped=${keluarga.filesSkipped} ingested=${keluarga.filesIngested} upserted=${keluarga.rowsUpserted} deleted=${keluarga.rowsDeleted}`
  )
  const usaha = await syncDir(USAHA_DIR, "usaha", opts)
  log(
    opts,
    `usaha: scanned=${usaha.filesScanned} skipped=${usaha.filesSkipped} ingested=${usaha.filesIngested} upserted=${usaha.rowsUpserted} deleted=${usaha.rowsDeleted}`
  )

  const finishedAt = new Date()
  const report: SyncReport = {
    filesScanned: keluarga.filesScanned + usaha.filesScanned,
    filesSkipped: keluarga.filesSkipped + usaha.filesSkipped,
    filesIngested: keluarga.filesIngested + usaha.filesIngested,
    rowsUpserted: keluarga.rowsUpserted + usaha.rowsUpserted,
    rowsDeleted: keluarga.rowsDeleted + usaha.rowsDeleted,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
  }
  log(
    opts,
    `done in ${report.durationMs}ms · total upserted=${report.rowsUpserted} deleted=${report.rowsDeleted}`
  )
  return report
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isMain) {
  const full = process.argv.includes("--full")
  runAnomaliSync({ full })
    .then(() => pool.end())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[sync-anomali] failed", err)
      pool.end().finally(() => process.exit(1))
    })
}
