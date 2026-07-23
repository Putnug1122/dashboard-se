/**
 * Client-side loader for the "Anomali Provinsi" page.
 *
 * The bulk of the data is sourced from a bundled CSV file
 * (`src/data/anomali37.csv`) that is loaded at build time via Vite's
 * `?raw` import. The file is committed alongside the app, so all
 * parsing/filtering/pagination happens in the browser.
 *
 * CSV columns (in order):
 *   assignment_id, kab, kec, desa, sls, subsls, pencacah, nama_kk,
 *   nama_usaha, jenis_usaha_value, kategori, assignment_status_alias,
 *   Link Assignment
 *
 * The CSV uses simple comma separation without quoted fields, but we
 * still use a quote-aware parser so any future field with a comma
 * (e.g. inside parentheses) is parsed correctly.
 *
 * The literal string "null" (or an empty value) in the `pencacah` column
 * is treated as "no officer assigned" and normalised to an empty string
 * via `normalizeCell()`.
 *
 * The user-controlled "perbaiki" indicator lives in the API
 * (`/api/anomali-provinsi/perbaiki`) and is merged into the parsed
 * CSV rows at load time. Absence of a flag means "belum" (not yet).
 *
 * The CSV uses simple comma separation without quoted fields, but we
 * still use a quote-aware parser so any future field with a comma
 * (e.g. inside parentheses) is parsed correctly.
 */

import csv from "@/data/anomali37.csv?raw"

export type TindakLanjutProvinsi = "PERBAIKI"
export type TindakLanjutProvinsiFilter = "BELUM" | TindakLanjutProvinsi

export type AnomaliProvinsiEntry = {
  assignmentId: string
  kab: string
  kec: string
  desa: string
  sls: string
  subsls: string
  pencacah: string
  namaKk: string
  namaUsaha: string
  jenisUsahaValue: string
  kategori: string
  assignmentStatusAlias: string
  linkAssignment: string
  /**
   * User-controlled follow-up flag. `null` means "belum" (no row in
   * `anomali_provinsi_tindak_lanjut`). The only valid non-null value
   * today is `"PERBAIKI"`.
   */
  tindakLanjut: TindakLanjutProvinsi | null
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

let csvRowsCache: Omit<AnomaliProvinsiEntry, "tindakLanjut">[] | null = null

function parseCsvRows(): Omit<AnomaliProvinsiEntry, "tindakLanjut">[] {
  if (csvRowsCache) return csvRowsCache
  const lines = csv.split(/\r?\n/).filter((l) => l.length > 0)
  const out: Omit<AnomaliProvinsiEntry, "tindakLanjut">[] = []
  for (let i = 1; i < lines.length; i++) {
    const c = splitCsvLine(lines[i])
    if (c.length < 12) continue
    out.push({
      assignmentId: c[0] ?? "",
      kab: c[1] ?? "",
      kec: c[2] ?? "",
      desa: c[3] ?? "",
      sls: c[4] ?? "",
      subsls: c[5] ?? "",
      pencacah: normalizeCell(c[6]),
      namaKk: c[7] ?? "",
      namaUsaha: c[8] ?? "",
      jenisUsahaValue: c[9] ?? "",
      kategori: c[10] ?? "",
      assignmentStatusAlias: c[11] ?? "",
      linkAssignment: c[12] ?? "",
    })
  }
  csvRowsCache = out
  return out
}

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
      else if (body?.error && typeof body.error === "object") {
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

export type AnomaliProvinsiBundle = {
  rows: AnomaliProvinsiEntry[]
  summary: AnomaliProvinsiSummary
}

export async function loadAnomaliProvinsiBundle(): Promise<AnomaliProvinsiBundle> {
  const baseRows = parseCsvRows()
  const statusMap = await fetchAnomaliProvinsiTindakLanjut()
  const rows: AnomaliProvinsiEntry[] = baseRows.map((r) => ({
    ...r,
    tindakLanjut: statusMap.get(r.assignmentId) ?? null,
  }))
  return { rows, summary: computeSummary(rows) }
}

function computeSummary(rows: AnomaliProvinsiEntry[]): AnomaliProvinsiSummary {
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
    if (r.kab) kabSet.add(r.kab)
    if (r.kec) kecSet.add(r.kec)
    if (r.desa) desaSet.add(r.desa)
    if (r.pencacah) pencacahSet.add(r.pencacah)
    if (r.kategori) katSet.add(r.kategori)
    if (r.kec) kecCounts.set(r.kec, (kecCounts.get(r.kec) ?? 0) + 1)
    if (r.pencacah)
      pencacahCounts.set(
        r.pencacah,
        (pencacahCounts.get(r.pencacah) ?? 0) + 1
      )
    if (r.kategori)
      katCounts.set(r.kategori, (katCounts.get(r.kategori) ?? 0) + 1)
    if (r.tindakLanjut === "PERBAIKI") totalPerbaiki += 1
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
