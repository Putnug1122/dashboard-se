/**
 * Client-side loader for the "Anomali Provinsi" page.
 *
 * The data is sourced from the folder `src/data/csv_kab07/`, loaded
 * at build time via Vite's `import.meta.glob` + `?raw` query. Each
 * CSV in that folder represents one type of anomaly; the page renders
 * one tab per file.
 *
 * All CSVs share the same leading columns (location codes, location
 * names, pencacah), then a variable number of "domain" columns, then a
 * trailing `Link Assignment` and `Tindak Lanjut/Penjelasan` column.
 * The parser uses the CSV header to figure out which column index
 * corresponds to which logical field, so files with extra columns
 * (e.g. `level_4_full_code` in anomali33) are handled transparently.
 *
 * The user-controlled "perbaiki" flag is fetched from the API
 * (`/api/anomali-provinsi/perbaiki`) and merged into the rows at load
 * time. Absence of a flag means "belum" (not yet).
 */

export type TindakLanjutProvinsi = "PERBAIKI"
export type TindakLanjutProvinsiFilter = "BELUM" | TindakLanjutProvinsi

/**
 * One parsed row from a single anomali CSV. The `nama` field is the
 * primary "person / business" name (nama_kk or nama_usaha, whichever
 * the anomali type uses). Everything else that is specific to the
 * anomaly type is preserved in `extras`, keyed by its CSV header.
 */
export type AnomaliRow = {
  assignmentId: string
  kab: string
  kec: string
  desa: string
  sls: string
  subsls: string
  namaKab: string
  namaKecamatan: string
  namaDesa: string
  namaSls: string
  subSls: string
  pencacah: string
  /** Primary "nama" (KK or Usaha, depending on the anomali type). */
  nama: string
  /** All other domain columns, keyed by their CSV header. */
  extras: Record<string, string>
  /** Free-text explanation from the "Tindak Lanjut/Penjelasan" column. */
  catatan: string
  /** User-controlled PERBAIKI flag. `null` means "belum". */
  status: TindakLanjutProvinsi | null
}

export type AnomaliExtraColumn = {
  /** Raw CSV column header (used as key in `row.extras`). */
  key: string
  /** Human-friendly label for the UI. */
  label: string
}

export type AnomaliTypeMeta = {
  /** Stable ID, also used as the tab value, e.g. "anomali20". */
  id: string
  /** Short label shown on the tab trigger, e.g. "Anomali 20". */
  tabLabel: string
  /** Full title shown above the table. */
  fullTitle: string
  /** Column header for the primary `nama` field. */
  namaLabel: string
  /** The CSV column name used for the primary `nama` field. */
  namaColumn: string
  /** Domain columns to display in the "Detail" area, in CSV order. */
  extraColumns: AnomaliExtraColumn[]
  /** Optional human-readable description shown on the tab. */
  description?: string
}

export type AnomaliProvinsiSummary = {
  total: number
  totalKab: number
  totalKecamatan: number
  totalDesa: number
  totalPencacah: number
  totalKategori: number
  totalPerbaiki: number
  totalBelum: number
  topKecamatan: { name: string; count: number } | null
  topPencacah: { name: string; count: number } | null
  topKategori: { name: string; count: number } | null
}

export type AnomaliType = AnomaliTypeMeta & {
  rows: AnomaliRow[]
  summary: AnomaliProvinsiSummary
}

/* ----------------------------- CSV parsing ----------------------------- */

function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ""
  let inQuote = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (inQuote) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (c === '"') {
        inQuote = false
      } else {
        cur += c
      }
    } else if (c === '"') {
      inQuote = true
    } else if (c === ",") {
      out.push(cur)
      cur = ""
    } else {
      cur += c
    }
  }
  out.push(cur)
  return out
}

/**
 * Treats the literal string "null" (case-insensitive) and whitespace as
 * an empty cell. Used to normalise the optional `pencacah` column.
 */
function normalizeCell(value: string | undefined): string {
  if (!value) return ""
  const trimmed = value.trim()
  if (!trimmed) return ""
  if (trimmed.toLowerCase() === "null") return ""
  return trimmed
}

/** Columns that are always present and have a fixed logical mapping. */
const COMMON_FIELDS = new Set([
  "assignment_id",
  "kab",
  "kec",
  "desa",
  "sls",
  "subsls",
  "nama_kab",
  "nama_kecamatan",
  "nama_desa",
  "nama_sls",
  "sub_sls",
  "pencacah",
  "catatan",
  "Link Assignment",
  "Tindak Lanjut/Penjelasan",
])

const NAMA_KK_COLUMN = "nama_kk"
const NAMA_USAHA_COLUMN = "nama_usaha"

type ParsedCsv = {
  meta: AnomaliTypeMeta
  rows: Omit<AnomaliRow, "status">[]
}

function parseCsv(filename: string, text: string): ParsedCsv {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0)
  if (lines.length === 0) {
    return {
      meta: {
        id: deriveId(filename),
        tabLabel: deriveTabLabel(filename),
        fullTitle: deriveFullTitle(filename),
        namaLabel: "Nama KK",
        namaColumn: "",
        extraColumns: [],
      },
      rows: [],
    }
  }
  const header = splitCsvLine(lines[0]).map((h) => h.trim())
  const indexByName = new Map<string, number>()
  header.forEach((h, i) => {
    if (h) indexByName.set(h, i)
  })

  // Determine the primary nama column (nama_kk first, else nama_usaha).
  const namaColumn = indexByName.has(NAMA_KK_COLUMN)
    ? NAMA_KK_COLUMN
    : indexByName.has(NAMA_USAHA_COLUMN)
      ? NAMA_USAHA_COLUMN
      : ""
  const namaLabel =
    namaColumn === NAMA_USAHA_COLUMN ? "Nama Usaha" : "Nama KK"

  // The extras are the domain columns that aren't part of the common
  // schema and aren't the primary `nama` column. We preserve them in
  // CSV order so the UI can render them in a stable way.
  const extraColumns: AnomaliExtraColumn[] = []
  for (const col of header) {
    if (!col) continue
    if (COMMON_FIELDS.has(col)) continue
    if (col === namaColumn) continue
    extraColumns.push({ key: col, label: prettyLabel(col) })
  }

  const meta: AnomaliTypeMeta = {
    id: deriveId(filename),
    tabLabel: deriveTabLabel(filename),
    fullTitle: deriveFullTitle(filename),
    namaLabel,
    namaColumn,
    extraColumns,
    description: ANOMALI_DESCRIPTIONS[deriveId(filename)],
  }

  const get = (cells: string[], name: string): string => {
    const idx = indexByName.get(name)
    if (idx === undefined) return ""
    return normalizeCell(cells[idx])
  }

  const rows: Omit<AnomaliRow, "status">[] = []
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i])
    if (cells.length === 0) continue
    const assignmentId = normalizeCell(
      cells[indexByName.get("assignment_id") ?? 0]
    )
    if (!assignmentId) continue

    const extras: Record<string, string> = {}
    for (const { key } of extraColumns) {
      const v = get(cells, key)
      if (v) extras[key] = v
    }
    const catatan =
      get(cells, "Tindak Lanjut/Penjelasan") || get(cells, "catatan")

    rows.push({
      assignmentId,
      kab: get(cells, "kab"),
      kec: get(cells, "kec"),
      desa: get(cells, "desa"),
      sls: get(cells, "sls"),
      subsls: get(cells, "subsls"),
      namaKab: get(cells, "nama_kab"),
      namaKecamatan: get(cells, "nama_kecamatan"),
      namaDesa: get(cells, "nama_desa"),
      namaSls: get(cells, "nama_sls"),
      subSls: get(cells, "sub_sls"),
      pencacah: get(cells, "pencacah"),
      nama: namaColumn ? get(cells, namaColumn) : "",
      extras,
      catatan,
    })
  }

  return { meta, rows }
}

function deriveId(filename: string): string {
  const base = filename.replace(/\.csv$/i, "")
  const m = base.match(/^(anomali\d+)/i)
  return m ? m[1].toLowerCase() : base.toLowerCase()
}

function deriveTabLabel(filename: string): string {
  const base = filename.replace(/\.csv$/i, "")
  const m = base.match(/^(anomali)(\d+)/i)
  if (!m) return base
  return `Anomali ${m[2]}`
}

function deriveFullTitle(filename: string): string {
  const base = filename.replace(/\.csv$/i, "")
  const m = base.match(/^anomali\d+_(.+)$/i)
  return m ? m[1] : base
}

function prettyLabel(column: string): string {
  return column
    .split("_")
    .map((w) =>
      w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w
    )
    .join(" ")
}

/**
 * Human-readable descriptions shown on specific anomaly tabs. Keyed by
 * the derived anomaly id (e.g. "anomali33"). Used when the CSV alone
 * doesn't carry enough context (for example, anomali33 has no location
 * name columns, so the affected locations are described here).
 */
const ANOMALI_DESCRIPTIONS: Record<string, string> = {
  anomali33: `Lokasi tempat tinggal selain:
- Kota Bengkulu: Kelurahan Lempuing, Kelurahan Bajak, Kelurahan Pondok Besi, Kelurahan Sawah Lebar, Kelurahan Pematang Gubernur (Kawasan Satuan Pelayanan Pemenuhan Gizi)
- Kabupaten Rejang Lebong: Kecamatan Curup Timur (Desa Duku Ulu, Desa Kampung Delima, dan Desa Kesambe Lama), Kecamatan Curup Utara (Desa Lubuk Kembang, Desa Seguring, dan Desa Tasikmalaya), Kecamatan Curup Selatan (Desa Rimbo Recap), Kecamatan Curup Tengah (Kelurahan Talang Rimbo Lama dan Kelurahan Talang Rimbo Baru)
- Kabupaten Seluma: Desa Bukit Peninjauan II
- Kabupaten Kaur: Desa Suka Bandung (Kawasan Dapur Satuan Pelayanan Pemenuhan Gizi)
Namun ada keluarga yang tercatat tempat pembuangan tinjanya menggunakan Instalasi Pengolahan Air Limbah (IPAL)`,
}

/* --------------------------- Vite glob loading ------------------------- */

const csvFiles = import.meta.glob<string>(
  "../data/csv_kab07/*.csv",
  { eager: true, query: "?raw", import: "default" }
)

let parsedTypesCache: ParsedCsv[] | null = null

function getParsedTypes(): ParsedCsv[] {
  if (parsedTypesCache) return parsedTypesCache
  const entries = Object.entries(csvFiles)
  entries.sort(([a], [b]) => a.localeCompare(b))
  const out: ParsedCsv[] = []
  for (const [path, text] of entries) {
    const filename = path.split("/").pop() ?? path
    out.push(parseCsv(filename, text))
  }
  parsedTypesCache = out
  return out
}

/* --------------------------- API helpers ------------------------------- */

function apiBase(): string {
  const base = import.meta.env.VITE_API_BASE_URL ?? ""
  return base ? base.replace(/\/$/, "") : ""
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const url = apiBase() + path
  const res = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  })
  if (!res.ok) {
    let message = `Permintaan gagal (${res.status})`
    try {
      const body = (await res.json()) as { error?: unknown }
      if (typeof body?.error === "string") message = body.error
      else if (body?.error && typeof body?.error === "object") {
        message = JSON.stringify(body.error)
      }
    } catch {
      /* ignore */
    }
    const err = new Error(message)
    ;(err as Error & { status?: number }).status = res.status
    throw err
  }
  return (await res.json()) as T
}

type ServerTindakLanjutItem = {
  assignmentId: string
  status: TindakLanjutProvinsi
  updatedAt: string
}

/**
 * Fetch all perbaiki marks from the API. Returns an empty list on error
 * so the page still renders (with everyone shown as "belum").
 */
export async function fetchAnomaliProvinsiTindakLanjut(): Promise<
  Map<string, TindakLanjutProvinsi>
> {
  try {
    const r = await api<{ items: ServerTindakLanjutItem[] }>(
      "/api/anomali-provinsi/perbaiki"
    )
    const map = new Map<string, TindakLanjutProvinsi>()
    for (const item of r.items) {
      map.set(item.assignmentId, item.status)
    }
    return map
  } catch (err) {
    console.error("[anomali-provinsi] tindak lanjut fetch failed", err)
    return new Map()
  }
}

export async function setAnomaliProvinsiTindakLanjut(
  assignmentId: string,
  status: TindakLanjutProvinsi
): Promise<{ assignmentId: string; status: TindakLanjutProvinsi }> {
  return api(
    `/api/anomali-provinsi/${encodeURIComponent(assignmentId)}/perbaiki`,
    {
      method: "PUT",
      body: JSON.stringify({ status }),
    }
  )
}

export async function clearAnomaliProvinsiTindakLanjut(
  assignmentId: string
): Promise<{ assignmentId: string; status: null }> {
  return api(
    `/api/anomali-provinsi/${encodeURIComponent(assignmentId)}/perbaiki`,
    { method: "DELETE" }
  )
}

/* ----------------------------- Public API ------------------------------ */

/**
 * Parses every CSV in `src/data/csv_kab07/` and merges it with the
 * perbaiki flags from the API. The returned list is ordered by
 * filename, so the tabs are rendered in a stable order.
 */
export async function loadAllAnomaliProvinsi(): Promise<AnomaliType[]> {
  const parsed = getParsedTypes()
  const statusMap = await fetchAnomaliProvinsiTindakLanjut()
  return parsed.map((p) => ({
    ...p.meta,
    rows: p.rows.map((r) => ({
      ...r,
      status: statusMap.get(r.assignmentId) ?? null,
    })),
    summary: computeSummary(p.rows, statusMap),
  }))
}

function computeSummary(
  rows: Omit<AnomaliRow, "status">[],
  statusMap: Map<string, TindakLanjutProvinsi>
): AnomaliProvinsiSummary {
  const kabSet = new Set<string>()
  const kecSet = new Set<string>()
  const desaSet = new Set<string>()
  const pencacahSet = new Set<string>()
  const katSet = new Set<string>()
  const kecCounts = new Map<string, number>()
  const pencacahCounts = new Map<string, number>()
  const katCounts = new Map<string, number>()
  let totalPerbaiki = 0
  for (const r of rows) {
    if (r.namaKab) kabSet.add(r.namaKab)
    if (r.namaKecamatan) kecSet.add(r.namaKecamatan)
    if (r.namaDesa) desaSet.add(r.namaDesa)
    if (r.pencacah) pencacahSet.add(r.pencacah)
    // "kategori" is a possible extra column (only anomali37 has it).
    const kategori = r.extras["kategori"]
    if (kategori) katSet.add(kategori)
    if (r.namaKecamatan)
      kecCounts.set(
        r.namaKecamatan,
        (kecCounts.get(r.namaKecamatan) ?? 0) + 1
      )
    if (r.pencacah)
      pencacahCounts.set(
        r.pencacah,
        (pencacahCounts.get(r.pencacah) ?? 0) + 1
      )
    if (kategori)
      katCounts.set(kategori, (katCounts.get(kategori) ?? 0) + 1)
    if (statusMap.get(r.assignmentId) === "PERBAIKI") totalPerbaiki += 1
  }
  return {
    total: rows.length,
    totalKab: kabSet.size,
    totalKecamatan: kecSet.size,
    totalDesa: desaSet.size,
    totalPencacah: pencacahSet.size,
    totalKategori: katSet.size,
    totalPerbaiki,
    totalBelum: rows.length - totalPerbaiki,
    topKecamatan: pickTop(kecCounts),
    topPencacah: pickTop(pencacahCounts),
    topKategori: pickTop(katCounts),
  }
}

function pickTop(
  counts: Map<string, number>
): { name: string; count: number } | null {
  let best: { name: string; count: number } | null = null
  for (const [name, count] of counts) {
    if (!best || count > best.count) best = { name, count }
  }
  return best
}

export function uniqueSorted(values: Iterable<string>): string[] {
  const set = new Set<string>()
  for (const v of values) {
    const s = v.trim()
    if (s) set.add(s)
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, "id-ID"))
}

/**
 * The FASIH detail page URL for a given assignment. We always go
 * through this so the path stays in one place — the CSV's own
 * `Link Assignment` column is ignored.
 */
export function buildFasihAssignmentUrl(assignmentId: string): string {
  return `https://fasih-sm.bps.go.id/app/assignment-detail/${encodeURIComponent(
    assignmentId
  )}`
}
