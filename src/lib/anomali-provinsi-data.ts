/**
 * Client-side loader for the "Anomali Provinsi" page.
 *
 * The data is sourced from a bundled CSV file (`src/data/anomali37.csv`)
 * that is loaded at build time via Vite's `?raw` import. The file is
 * committed alongside the app, so all parsing/filtering/pagination
 * happens in the browser — no API call is needed.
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
 */

import csv from "@/data/anomali37.csv?raw"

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
}

export type AnomaliProvinsiSummary = {
  total: number
  totalKab: number
  totalKecamatan: number
  totalDesa: number
  totalPencacah: number
  totalKategori: number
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

let cache: AnomaliProvinsiEntry[] | null = null

function parseAll(): AnomaliProvinsiEntry[] {
  if (cache) return cache
  const lines = csv.split(/\r?\n/).filter((l) => l.length > 0)
  const out: AnomaliProvinsiEntry[] = []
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
  cache = out
  return out
}

export function getAllAnomaliProvinsi(): AnomaliProvinsiEntry[] {
  return parseAll()
}

export function getAnomaliProvinsiSummary(): AnomaliProvinsiSummary {
  const rows = parseAll()
  const kabSet = new Set<string>()
  const kecSet = new Set<string>()
  const desaSet = new Set<string>()
  const pencacahSet = new Set<string>()
  const katSet = new Set<string>()
  const kecCounts = new Map<string, number>()
  const pencacahCounts = new Map<string, number>()
  const katCounts = new Map<string, number>()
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
    if (r.kategori) katCounts.set(r.kategori, (katCounts.get(r.kategori) ?? 0) + 1)
  }
  return {
    total: rows.length,
    totalKab: kabSet.size,
    totalKecamatan: kecSet.size,
    totalDesa: desaSet.size,
    totalPencacah: pencacahSet.size,
    totalKategori: katSet.size,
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
