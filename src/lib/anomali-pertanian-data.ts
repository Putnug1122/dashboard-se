/**
 * Client-side loader for the "Anomali Pertanian" page.
 *
 * The bulk of the data is sourced from a bundled CSV file
 * (`src/data/anomalipadi.csv`) that is loaded at build time via Vite's
 * `?raw` import. The file is committed alongside the app, so all
 * parsing/filtering/pagination happens in the browser.
 *
 * CSV columns (in order):
 *   assignment_id, kab, kec, desa, sls, nama_usaha, kategori, petugas,
 *   luas_lahan_bulanan, luas_lahan_tahunan, pendapatan_usaha_bulanan,
 *   pendapatan_usaha_tahunan, biaya_produksi_bulanan,
 *   biaya_produksi_tahunan, Link Assignment
 *
 * The CSV uses simple comma separation but a few fields can be quoted
 * (e.g. when the nama_usaha contains a comma), so we use a quote-aware
 * parser. The literal string "null" or an empty value in the `petugas`
 * column is treated as "no officer assigned" and normalised to an empty
 * string via `normalizeCell()`.
 *
 * The user-controlled "perbaiki" indicator lives in the API
 * (`/api/anomali-pertanian/perbaiki`) and is merged into the parsed
 * CSV rows at load time. Absence of a flag means "belum" (not yet).
 */

import csv from "@/data/anomalipadi.csv?raw"

export type TindakLanjutPertanian = "PERBAIKI"
export type TindakLanjutPertanianFilter = "BELUM" | TindakLanjutPertanian

export type AnomaliPertanianEntry = {
  assignmentId: string
  kab: string
  kec: string
  desa: string
  sls: string
  namaUsaha: string
  kategori: string
  petugas: string
  luasLahanBulanan: number
  luasLahanTahunan: number
  pendapatanUsahaBulanan: number
  pendapatanUsahaTahunan: number
  biayaProduksiBulanan: number
  biayaProduksiTahunan: number
  linkAssignment: string
  /**
   * User-controlled follow-up flag. `null` means "belum" (no row in
   * `anomali_pertanian_tindak_lanjut`). The only valid non-null value
   * today is `"PERBAIKI"`.
   */
  tindakLanjut: TindakLanjutPertanian | null
}

export type AnomaliPertanianSummary = {
  total: number
  totalKab: number
  totalKecamatan: number
  totalDesa: number
  totalPetugas: number
  totalKategori: number
  totalPerbaiki: number
  totalBelum: number
  totalLuasLahanTahunan: number
  totalPendapatanTahunan: number
  totalBiayaProduksiTahunan: number
  topKecamatan: { name: string; count: number } | null
  topPetugas: { name: string; count: number } | null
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
 * an empty cell. Used to normalise the optional `petugas` column.
 */
function normalizeCell(value: string | undefined): string {
  if (!value) return ""
  const trimmed = value.trim()
  if (!trimmed) return ""
  if (trimmed.toLowerCase() === "null") return ""
  return trimmed
}

/**
 * Parses a numeric cell from the CSV. Empty / "null" / non-numeric
 * values are normalised to `0` so the totals in the summary stay
 * meaningful (e.g. "luas_lahan_tahunan belum diisi" counts as 0 m²).
 */
function parseNumberCell(value: string | undefined): number {
  const v = normalizeCell(value)
  if (!v) return 0
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

let csvRowsCache: Omit<AnomaliPertanianEntry, "tindakLanjut">[] | null = null

function parseCsvRows(): Omit<AnomaliPertanianEntry, "tindakLanjut">[] {
  if (csvRowsCache) return csvRowsCache
  const lines = csv.split(/\r?\n/).filter((l) => l.length > 0)
  const out: Omit<AnomaliPertanianEntry, "tindakLanjut">[] = []
  for (let i = 1; i < lines.length; i++) {
    const c = splitCsvLine(lines[i])
    if (c.length < 15) continue
    out.push({
      assignmentId: c[0] ?? "",
      kab: c[1] ?? "",
      kec: c[2] ?? "",
      desa: c[3] ?? "",
      sls: c[4] ?? "",
      namaUsaha: c[5] ?? "",
      kategori: c[6] ?? "",
      petugas: normalizeCell(c[7]),
      luasLahanBulanan: parseNumberCell(c[8]),
      luasLahanTahunan: parseNumberCell(c[9]),
      pendapatanUsahaBulanan: parseNumberCell(c[10]),
      pendapatanUsahaTahunan: parseNumberCell(c[11]),
      biayaProduksiBulanan: parseNumberCell(c[12]),
      biayaProduksiTahunan: parseNumberCell(c[13]),
      linkAssignment: c[14] ?? "",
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
  status: TindakLanjutPertanian
  updatedAt: string
}

/**
 * Fetch all perbaiki marks from the API. Returns an empty list on error
 * so the page still renders (with everyone shown as "belum").
 */
export async function fetchAnomaliPertanianTindakLanjut(): Promise<
  Map<string, TindakLanjutPertanian>
> {
  try {
    const r = await api<{ items: ServerTindakLanjutItem[] }>(
      "/api/anomali-pertanian/perbaiki"
    )
    const map = new Map<string, TindakLanjutPertanian>()
    for (const item of r.items) {
      map.set(item.assignmentId, item.status)
    }
    return map
  } catch (err) {
    console.error("[anomali-pertanian] tindak lanjut fetch failed", err)
    return new Map()
  }
}

export async function setAnomaliPertanianTindakLanjut(
  assignmentId: string,
  status: TindakLanjutPertanian
): Promise<{ assignmentId: string; status: TindakLanjutPertanian }> {
  return api(
    `/api/anomali-pertanian/${encodeURIComponent(assignmentId)}/perbaiki`,
    {
      method: "PUT",
      body: JSON.stringify({ status }),
    }
  )
}

export async function clearAnomaliPertanianTindakLanjut(
  assignmentId: string
): Promise<{ assignmentId: string; status: null }> {
  return api(
    `/api/anomali-pertanian/${encodeURIComponent(assignmentId)}/perbaiki`,
    { method: "DELETE" }
  )
}

export type AnomaliPertanianBundle = {
  rows: AnomaliPertanianEntry[]
  summary: AnomaliPertanianSummary
}

export async function loadAnomaliPertanianBundle(): Promise<AnomaliPertanianBundle> {
  const baseRows = parseCsvRows()
  const statusMap = await fetchAnomaliPertanianTindakLanjut()
  const rows: AnomaliPertanianEntry[] = baseRows.map((r) => ({
    ...r,
    tindakLanjut: statusMap.get(r.assignmentId) ?? null,
  }))
  return { rows, summary: computeSummary(rows) }
}

function computeSummary(rows: AnomaliPertanianEntry[]): AnomaliPertanianSummary {
  const kabSet = new Set<string>()
  const kecSet = new Set<string>()
  const desaSet = new Set<string>()
  const petugasSet = new Set<string>()
  const katSet = new Set<string>()
  const kecCounts = new Map<string, number>()
  const petugasCounts = new Map<string, number>()
  const katCounts = new Map<string, number>()
  let totalPerbaiki = 0
  let totalLuasLahanTahunan = 0
  let totalPendapatanTahunan = 0
  let totalBiayaProduksiTahunan = 0
  for (const r of rows) {
    if (r.kab) kabSet.add(r.kab)
    if (r.kec) kecSet.add(r.kec)
    if (r.desa) desaSet.add(r.desa)
    if (r.petugas) petugasSet.add(r.petugas)
    if (r.kategori) katSet.add(r.kategori)
    if (r.kec) kecCounts.set(r.kec, (kecCounts.get(r.kec) ?? 0) + 1)
    if (r.petugas)
      petugasCounts.set(
        r.petugas,
        (petugasCounts.get(r.petugas) ?? 0) + 1
      )
    if (r.kategori)
      katCounts.set(r.kategori, (katCounts.get(r.kategori) ?? 0) + 1)
    if (r.tindakLanjut === "PERBAIKI") totalPerbaiki += 1
    totalLuasLahanTahunan += r.luasLahanTahunan
    totalPendapatanTahunan += r.pendapatanUsahaTahunan
    totalBiayaProduksiTahunan += r.biayaProduksiTahunan
  }
  return {
    total: rows.length,
    totalKab: kabSet.size,
    totalKecamatan: kecSet.size,
    totalDesa: desaSet.size,
    totalPetugas: petugasSet.size,
    totalKategori: katSet.size,
    totalPerbaiki,
    totalBelum: rows.length - totalPerbaiki,
    totalLuasLahanTahunan,
    totalPendapatanTahunan,
    totalBiayaProduksiTahunan,
    topKecamatan: pickTop(kecCounts),
    topPetugas: pickTop(petugasCounts),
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
