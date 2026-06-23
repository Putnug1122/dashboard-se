/**
 * Aggregator for the "kontribusi" (GitHub-style contribution) page.
 *
 * The 486 (and counting) JSON files in `src/data/datatable/` are large
 * dumps of individual assignment rows. Vite is told to bundle them via
 * `import.meta.glob` with `{ eager: true, import: "default" }`, which
 * produces a single record map at build time. The aggregator then walks
 * each row once and counts how many rows on each day have
 * `assignmentStatusAlias === "SUBMITTED BY Pencacah"`.
 *
 * The folder is git-ignored (see `.gitignore`) so contributors can pull
 * it locally without bloating the repo. When the folder is missing or
 * empty the page renders an empty-state.
 */

export type DataTableRow = {
  assignmentStatusAlias?: string
  dateModified?: string
  dateCreated?: string
  currentUserUsername?: string
  currentUserFullname?: string
  currentSurveyRoleName?: string
  currentUserId?: string
  region?: {
    level1?: { name?: string }
    level2?: { name?: string }
    level3?: { name?: string; code?: string }
    level4?: { name?: string; code?: string }
    level5?: { name?: string; code?: string }
    level6?: { name?: string; code?: string }
  }
}

export type DataTableFile = {
  searchData?: DataTableRow[]
  searchAggregation?: Array<{ keyAggregation: string; docCount: number }>
  totalHit?: number
}

export type DailyCount = {
  /** YYYY-MM-DD in local time */
  date: string
  count: number
  /** Total rows (any status) on this date — useful as a "vs. total" metric. */
  total: number
  /** Number of submissions in each of the 24 hours of the day, indexed 0–23. */
  hourly: number[]
}

export type ContribMeta = {
  counts: Record<string, DailyCount>
  totalSubmitted: number
  totalRows: number
  byStatus: Record<string, number>
  perKecamatan: Record<string, number>
  /** Sorted unique kecamatan names present in the data (level3.name). */
  kecamatanOptions: string[]
  /** Aggregate count per hour of the day (0–23), summed across the whole range. */
  hourlyTotals: number[]
  startDate: string
  endDate: string
  /** The kecamatan filter that produced this meta, or null for "all". */
  filterKecamatan: string | null
}

const START_ISO = "2026-06-15"
const END_ISO = "2026-08-31"
const SUBMITTED_ALIAS = "SUBMITTED BY Pencacah"

const dataFiles = import.meta.glob<Record<string, unknown> | DataTableFile>(
  "../data/datatable/*.json",
  { eager: true }
)

function eachDate(startISO: string, endISO: string): string[] {
  const out: string[] = []
  const cur = new Date(startISO + "T00:00:00")
  const end = new Date(endISO + "T00:00:00")
  if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime())) return out
  while (cur <= end) {
    const y = cur.getFullYear()
    const m = String(cur.getMonth() + 1).padStart(2, "0")
    const d = String(cur.getDate()).padStart(2, "0")
    out.push(`${y}-${m}-${d}`)
    cur.setDate(cur.getDate() + 1)
  }
  return out
}

/** Returns [dateKey, hour] for an ISO datetime, or null if unparseable. */
function toDateHour(iso: string | undefined): [string, number] | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return [`${y}-${m}-${day}`, d.getHours()]
}

export type ComputeOptions = {
  /** Filter to a specific kecamatan name (region.level3.name). `null` = all. */
  kecamatan?: string | null
}

/**
 * Lists all unique kecamatan names present in the data, ignoring any
 * row filter. Cheap enough to call once on page mount.
 */
export function listKecamatanOptions(): string[] {
  const set = new Set<string>()
  for (const raw of Object.values(dataFiles)) {
    const file = raw as DataTableFile
    for (const row of file.searchData ?? []) {
      const name = row.region?.level3?.name?.trim()
      if (name) set.add(name)
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

export function computeContribMeta(opts: ComputeOptions = {}): ContribMeta {
  const kecFilter = opts.kecamatan ?? null
  const counts: Record<string, DailyCount> = {}
  for (const k of eachDate(START_ISO, END_ISO)) {
    counts[k] = { date: k, count: 0, total: 0, hourly: new Array(24).fill(0) }
  }

  const byStatus: Record<string, number> = {}
  const perKecamatan: Record<string, number> = {}
  const hourlyTotals = new Array(24).fill(0) as number[]
  let totalSubmitted = 0
  let totalRows = 0

  for (const raw of Object.values(dataFiles)) {
    const file = raw as DataTableFile
    const rows = file.searchData ?? []
    for (const row of rows) {
      // Always track the global `byStatus` + `totalRows` so they stay
      // useful as a denominator when the user filters down.
      totalRows += 1
      const alias = (row.assignmentStatusAlias ?? "").trim()
      if (alias) byStatus[alias] = (byStatus[alias] ?? 0) + 1

      // When a kecamatan filter is active, only count rows that belong
      // to that kecamatan in the per-day buckets and totals.
      const rowKec = row.region?.level3?.name?.trim() ?? ""
      if (kecFilter && rowKec !== kecFilter) continue

      const dh = toDateHour(row.dateModified) ?? toDateHour(row.dateCreated)
      if (!dh) continue
      const [dateKey, hour] = dh
      if (!counts[dateKey]) {
        // Outside our range — still count in the global totals but skip
        // the day-bucket.
        if (alias === SUBMITTED_ALIAS) totalSubmitted += 1
        continue
      }
      counts[dateKey].total += 1

      if (alias === SUBMITTED_ALIAS) {
        counts[dateKey].count += 1
        counts[dateKey].hourly[hour] += 1
        hourlyTotals[hour] += 1
        totalSubmitted += 1

        if (rowKec) perKecamatan[rowKec] = (perKecamatan[rowKec] ?? 0) + 1
      }
    }
  }

  return {
    counts,
    totalSubmitted,
    totalRows,
    byStatus,
    perKecamatan,
    kecamatanOptions: listKecamatanOptions(),
    hourlyTotals,
    startDate: START_ISO,
    endDate: END_ISO,
    filterKecamatan: kecFilter,
  }
}

export const CONTRIB_START_ISO = START_ISO
export const CONTRIB_END_ISO = END_ISO
export const CONTRIB_SUBMITTED_ALIAS = SUBMITTED_ALIAS
