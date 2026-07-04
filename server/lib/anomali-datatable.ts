/**
 * In-memory lookup tables for the anomali page.
 *
 * Two sources, both loaded ONCE at server start (per the user's "static
 * after first read" preference) and cached for the lifetime of the
 * process:
 *
 *   1. `src/data/progress.json` — the tree of pengawas + their pencacah.
 *      Used to resolve the officer display name from an anomali's
 *      `id_petugas`. The pencacah and pengawas JSON files don't have a
 *      `name` field, but progress.json does. We also pick up pencacah
 *      under `unmatched.pencacah` so the two pencacah that aren't
 *      attached to a pengawas still get a name.
 *
 *   2. `src/data/datatable/*.json` — one entry per assignment, with the
 *      listing name in `data1`. Used only as a fallback for
 *      `nama_tercantum` when the anomali's own field is null and we
 *      still want to show *something* for the assignment. Optional —
 *      if the folder is absent the API still works, just without the
 *      resolved listing name.
 *
 * Both sources are updated every ~2 days by an external process. To
 * pick up new data the server has to be restarted (matches the existing
 * pattern for the GitHub proxy / progress data — none of them reload
 * mid-process).
 */
import { readFile, readdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"
import { env } from "../env"

const __dirname = dirname(fileURLToPath(import.meta.url))
const PROGRESS_PATH = resolve(__dirname, "../../src/data/progress.json")
const DATATABLE_DIR = resolve(__dirname, "../../src/data/datatable")

type ProgressUser = {
  userId?: string
  name?: string
  email?: string
  pencacah?: ProgressUser[]
}

type ProgressFile = {
  pengawas?: ProgressUser[]
  unmatched?: {
    pencacah?: ProgressUser[]
    pengawas?: ProgressUser[]
  }
}

type DataTableFile = {
  searchData?: Array<{
    id?: string
    data1?: string
    assignmentStatusAlias?: string
    assignmentStatusId?: number
  }>
}

export type AssignmentStatus = {
  /** The human-readable alias, e.g. "OPEN" / "APPROVED BY Pengawas". */
  alias: string
  /** The numeric id (1..n). */
  id: number
}

type Snapshot = {
  /** userId → display name (from progress.json). */
  byUserId: Map<string, string>
  /** assignment id → first listing name (from datatable). */
  byAssignmentId: Map<string, string>
  /** assignment id → assignment status (from datatable). */
  byAssignmentStatus: Map<string, AssignmentStatus>
  /** Whether the lookup is enabled (env flag) AND we actually loaded anything. */
  enabled: boolean
  progressLoaded: boolean
  progressUserCount: number
  datatableLoaded: boolean
  datatableFileCount: number
  datatableRowCount: number
  loadedAt: Date
}

let cached: Snapshot | null = null
let inflight: Promise<Snapshot> | null = null

async function readDirSafe(dir: string): Promise<string[]> {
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

function pickName(u: ProgressUser): string | null {
  if (typeof u.name === "string" && u.name.trim().length > 0) {
    return u.name.trim()
  }
  if (typeof u.email === "string" && u.email.trim().length > 0) {
    return u.email.trim()
  }
  return null
}

function pickUserId(u: ProgressUser): string | null {
  if (typeof u.userId === "string" && u.userId.length > 0) return u.userId
  return null
}

function ingestProgressUsers(
  users: ProgressUser[] | undefined,
  byUserId: Map<string, string>
) {
  if (!Array.isArray(users)) return 0
  let n = 0
  for (const u of users) {
    const id = pickUserId(u)
    const name = pickName(u)
    if (id && name && !byUserId.has(id)) {
      byUserId.set(id, name)
      n += 1
    }
    if (Array.isArray(u.pencacah) && u.pencacah.length > 0) {
      n += ingestProgressUsers(u.pencacah, byUserId)
    }
  }
  return n
}

async function loadProgress(
  byUserId: Map<string, string>
): Promise<{ loaded: boolean; userCount: number }> {
  let raw: string
  try {
    raw = await readFile(PROGRESS_PATH, "utf-8")
  } catch {
    console.warn(
      `[anomali-datatable] progress.json not found at ${PROGRESS_PATH} — officer name lookups will be empty`
    )
    return { loaded: false, userCount: 0 }
  }
  let parsed: ProgressFile
  try {
    parsed = JSON.parse(raw) as ProgressFile
  } catch (err) {
    console.warn("[anomali-datatable] progress.json is invalid JSON:", err)
    return { loaded: false, userCount: 0 }
  }
  const n =
    ingestProgressUsers(parsed.pengawas, byUserId) +
    ingestProgressUsers(parsed.unmatched?.pencacah, byUserId) +
    ingestProgressUsers(parsed.unmatched?.pengawas, byUserId)
  return { loaded: true, userCount: n }
}

async function loadDatatable(
  byAssignmentId: Map<string, string>,
  byAssignmentStatus: Map<string, AssignmentStatus>
): Promise<{ loaded: boolean; fileCount: number; rowCount: number }> {
  const files = await readDirSafe(DATATABLE_DIR)
  if (files.length === 0) {
    return { loaded: false, fileCount: 0, rowCount: 0 }
  }
  let rowCount = 0
  for (const fileName of files) {
    let raw: string
    try {
      raw = await readFile(resolve(DATATABLE_DIR, fileName), "utf-8")
    } catch (err) {
      console.warn(`[anomali-datatable] cannot read ${fileName}:`, err)
      continue
    }
    let parsed: DataTableFile
    try {
      parsed = JSON.parse(raw) as DataTableFile
    } catch (err) {
      console.warn(`[anomali-datatable] invalid JSON in ${fileName}:`, err)
      continue
    }
    const rows = Array.isArray(parsed.searchData) ? parsed.searchData : []
    for (const r of rows) {
      const name = typeof r.data1 === "string" ? r.data1.trim() : ""
      if (typeof r.id === "string" && r.id.length > 0) {
        if (name && !byAssignmentId.has(r.id)) {
          byAssignmentId.set(r.id, name)
        }
        const alias =
          typeof r.assignmentStatusAlias === "string"
            ? r.assignmentStatusAlias.trim()
            : ""
        const id = typeof r.assignmentStatusId === "number"
          ? r.assignmentStatusId
          : null
        if (alias && id !== null && !byAssignmentStatus.has(r.id)) {
          byAssignmentStatus.set(r.id, { alias, id })
        }
      }
      rowCount += 1
    }
  }
  return { loaded: true, fileCount: files.length, rowCount }
}

async function buildSnapshot(): Promise<Snapshot> {
  // Production builds don't ship src/data/{progress.json,datatable/} —
  // they're refreshed on a local machine and the data lives in Postgres.
  // Skip the file scan entirely when the flag is off so we don't spam
  // "not found" warnings on every boot.
  if (!env.ANOMALI_LOOKUP_ENABLED) {
    return {
      byUserId: new Map(),
      byAssignmentId: new Map(),
      byAssignmentStatus: new Map(),
      enabled: false,
      progressLoaded: false,
      progressUserCount: 0,
      datatableLoaded: false,
      datatableFileCount: 0,
      datatableRowCount: 0,
      loadedAt: new Date(),
    }
  }
  const byUserId = new Map<string, string>()
  const byAssignmentId = new Map<string, string>()
  const byAssignmentStatus = new Map<string, AssignmentStatus>()
  const progress = await loadProgress(byUserId)
  const datatable = await loadDatatable(byAssignmentId, byAssignmentStatus)
  return {
    byUserId,
    byAssignmentId,
    byAssignmentStatus,
    enabled: true,
    progressLoaded: progress.loaded,
    progressUserCount: progress.userCount,
    datatableLoaded: datatable.loaded,
    datatableFileCount: datatable.fileCount,
    datatableRowCount: datatable.rowCount,
    loadedAt: new Date(),
  }
}

/** Return the cached snapshot, building it on the first call. */
export async function getAnomaliDatatable(): Promise<Snapshot> {
  if (cached) return cached
  if (inflight) return inflight
  inflight = buildSnapshot().then((s) => {
    cached = s
    inflight = null
    return s
  })
  return inflight
}

/** Build the snapshot at server boot and log a short summary. */
export async function preloadAnomaliDatatable(): Promise<Snapshot> {
  const s = await getAnomaliDatatable()
  if (!s.enabled) {
    console.log(
      "[anomali-datatable] lookup disabled (ANOMALI_LOOKUP_ENABLED=false) — officer/listing name enrichment will be empty"
    )
    return s
  }
  const parts: string[] = []
  if (s.progressLoaded) {
    parts.push(`progress: ${s.progressUserCount} named users`)
  } else {
    parts.push("progress: missing")
  }
  if (s.datatableLoaded) {
    parts.push(
      `datatable: ${s.datatableRowCount.toLocaleString("id-ID")} rows from ${s.datatableFileCount} files`
    )
  } else {
    parts.push("datatable: missing")
  }
  console.log(`[anomali-datatable] loaded · ${parts.join(" · ")}`)
  return s
}

/** Resolve the officer display name for a given `id_petugas`, or null. */
export function resolveNamaPetugas(
  snap: Snapshot,
  idPetugas: string | null
): string | null {
  if (!idPetugas) return null
  return snap.byUserId.get(idPetugas) ?? null
}

/**
 * Resolve the listing name for an anomali. Prefers the anomali's own
 * `nama_tercantum`; falls back to the datatable's `data1` for that
 * assignment id.
 */
export function resolveNamaTercantum(
  snap: Snapshot,
  namaTercantum: string | null,
  assignmentId: string | null
): string | null {
  if (namaTercantum && namaTercantum.length > 0) return namaTercantum
  if (!assignmentId) return null
  return snap.byAssignmentId.get(assignmentId) ?? null
}

/** Resolve the assignment status for a given `assignment_id`, or null. */
export function resolveAssignmentStatus(
  snap: Snapshot,
  assignmentId: string | null
): AssignmentStatus | null {
  if (!assignmentId) return null
  return snap.byAssignmentStatus.get(assignmentId) ?? null
}

/** Distinct assignment status aliases present in the snapshot, sorted. */
export function listAssignmentStatusAliases(snap: Snapshot): string[] {
  const set = new Set<string>()
  for (const s of snap.byAssignmentStatus.values()) set.add(s.alias)
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}
