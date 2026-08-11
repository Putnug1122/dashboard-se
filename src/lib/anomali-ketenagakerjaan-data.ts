/**
 * Client-side loader for the "Anomali Ketenagakerjaan" page.
 *
 * Sources data from 6 CSV parts (`src/data/ketenagakerjaan/part1.csv`
 * through `part6.csv`), loaded at build time via Vite's `?raw` import.
 * The files are committed alongside the app, so all parsing/filtering/
 * pagination happens in the browser.
 *
 * CSV columns (in order — all 6 files share the same header):
 *   assignment_id, nama_prelist, kab, kec, desa, sls, nama_usaha,
 *   kategori, petugas, jumlah_pekerja_dibayar, Link Assignment
 */

import csv1 from "@/data/ketenagakerjaan/part1.csv?raw"
import csv2 from "@/data/ketenagakerjaan/part2.csv?raw"
import csv3 from "@/data/ketenagakerjaan/part3.csv?raw"
import csv4 from "@/data/ketenagakerjaan/part4.csv?raw"
import csv5 from "@/data/ketenagakerjaan/part5.csv?raw"
import csv6 from "@/data/ketenagakerjaan/part6.csv?raw"

export type TindakLanjutKetenagakerjaan = "PERBAIKI"
export type TindakLanjutKetenagakerjaanFilter =
  | "BELUM"
  | TindakLanjutKetenagakerjaan

export type AnomaliKetenagakerjaanEntry = {
  assignmentId: string
  namaPrelist: string
  kab: string
  kec: string
  desa: string
  sls: string
  namaUsaha: string
  kategori: string
  petugas: string
  jumlahPekerjaDibayar: number
  linkAssignment: string
  searchHaystack: string
  tindakLanjut: TindakLanjutKetenagakerjaan | null
}

export type AnomaliKetenagakerjaanSummary = {
  total: number
  totalKab: number
  totalKecamatan: number
  totalDesa: number
  totalPetugas: number
  totalKategori: number
  totalPerbaiki: number
  totalBelum: number
  totalPekerjaDibayar: number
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

function normalizeCell(value: string | undefined): string {
  if (!value) return ""
  const trimmed = value.trim()
  if (!trimmed) return ""
  if (trimmed.toLowerCase() === "null") return ""
  return trimmed
}

function parseNumberCell(value: string | undefined): number {
  const v = normalizeCell(value)
  if (!v) return 0
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

type ParsedRow = Omit<AnomaliKetenagakerjaanEntry, "tindakLanjut">

let csvCache: ParsedRow[] | null = null
let optionsCache: {
  kec: string[]
  kategori: string[]
  petugas: string[]
} | null = null

function parseCsvParts(): ParsedRow[] {
  if (csvCache) return csvCache
  const parts = [csv1, csv2, csv3, csv4, csv5, csv6]
  const out: ParsedRow[] = []
  const kecSet = new Set<string>()
  const katSet = new Set<string>()
  const petugasSet = new Set<string>()

  for (let p = 0; p < parts.length; p++) {
    const lines = parts[p].split(/\r?\n/)
    const startLine = p === 0 ? 1 : 1 // All parts have headers
    for (let i = startLine; i < lines.length; i++) {
      const line = lines[i]
      if (!line) continue
      const c = splitCsvLine(line)
      if (c.length < 10) continue
      // Skip the header line (assignment_id check) for parts 2-6
      if (c[0] === "assignment_id") continue
      const kec = c[3] ?? ""
      const kategori = c[7] ?? ""
      const petugas = normalizeCell(c[8])
      if (kec) kecSet.add(kec)
      if (kategori) katSet.add(kategori)
      if (petugas) petugasSet.add(petugas)
      const jumlahPekerjaDibayar = parseNumberCell(c[9])
      out.push({
        assignmentId: c[0] ?? "",
        namaPrelist: c[1] ?? "",
        kab: c[2] ?? "",
        kec,
        desa: c[4] ?? "",
        sls: c[5] ?? "",
        namaUsaha: c[6] ?? "",
        kategori,
        petugas,
        jumlahPekerjaDibayar,
        linkAssignment: c[10] ?? "",
        searchHaystack: [c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8]]
          .join(" ")
          .toLowerCase(),
      })
    }
  }
  csvCache = out
  optionsCache = {
    kec: Array.from(kecSet).sort((a, b) => a.localeCompare(b, "id-ID")),
    kategori: Array.from(katSet).sort((a, b) => a.localeCompare(b, "id-ID")),
    petugas: Array.from(petugasSet).sort((a, b) => a.localeCompare(b, "id-ID")),
  }
  return out
}

function getOptions() {
  parseCsvParts()
  return optionsCache!
}

export function getAnomaliKetenagakerjaanFilterOptions() {
  return getOptions()
}

function apiBase(): string {
  const base = import.meta.env.VITE_API_BASE_URL ?? ""
  return base ? base.replace(/\/$/, "") : ""
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const url = apiBase() + path
  const res = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    let message = `Permintaan gagal (${res.status})`
    try {
      const body = (await res.json()) as { error?: unknown }
      if (typeof body?.error === "string") message = body.error
      else if (body?.error && typeof body.error === "object")
        message = JSON.stringify(body.error)
    } catch { /* ignore */ }
    const err = new Error(message)
    ;(err as Error & { status?: number }).status = res.status
    throw err
  }
  return (await res.json()) as T
}

type ServerTindakLanjutItem = {
  assignmentId: string
  status: TindakLanjutKetenagakerjaan
  updatedAt: string
}

export async function fetchAnomaliKetenagakerjaanTindakLanjut(): Promise<
  Map<string, TindakLanjutKetenagakerjaan>
> {
  try {
    const r = await api<{ items: ServerTindakLanjutItem[] }>(
      "/api/anomali-ketenagakerjaan/perbaiki"
    )
    const map = new Map<string, TindakLanjutKetenagakerjaan>()
    for (const item of r.items) map.set(item.assignmentId, item.status)
    return map
  } catch (err) {
    console.error("[anomali-ketenagakerjaan] tindak lanjut fetch failed", err)
    return new Map()
  }
}

export async function setAnomaliKetenagakerjaanTindakLanjut(
  assignmentId: string,
  status: TindakLanjutKetenagakerjaan
): Promise<{ assignmentId: string; status: TindakLanjutKetenagakerjaan }> {
  return api(
    `/api/anomali-ketenagakerjaan/${encodeURIComponent(assignmentId)}/perbaiki`,
    { method: "PUT", body: JSON.stringify({ status }) }
  )
}

export async function clearAnomaliKetenagakerjaanTindakLanjut(
  assignmentId: string
): Promise<{ assignmentId: string; status: null }> {
  return api(
    `/api/anomali-ketenagakerjaan/${encodeURIComponent(assignmentId)}/perbaiki`,
    { method: "DELETE" }
  )
}

export type AnomaliKetenagakerjaanBundle = {
  rows: AnomaliKetenagakerjaanEntry[]
  summary: AnomaliKetenagakerjaanSummary
}

export async function loadAnomaliKetenagakerjaanBundle(): Promise<AnomaliKetenagakerjaanBundle> {
  const baseRows = parseCsvParts()
  const statusMap = await fetchAnomaliKetenagakerjaanTindakLanjut()
  const rows: AnomaliKetenagakerjaanEntry[] = baseRows.map((r) => ({
    ...r,
    tindakLanjut: statusMap.get(r.assignmentId) ?? null,
  }))
  return { rows, summary: computeSummary(rows) }
}

function computeSummary(
  rows: AnomaliKetenagakerjaanEntry[]
): AnomaliKetenagakerjaanSummary {
  const kabSet = new Set<string>()
  const kecSet = new Set<string>()
  const desaSet = new Set<string>()
  const petugasSet = new Set<string>()
  const katSet = new Set<string>()
  const kecCounts = new Map<string, number>()
  const petugasCounts = new Map<string, number>()
  const katCounts = new Map<string, number>()
  let totalPerbaiki = 0
  let totalPekerjaDibayar = 0
  for (const r of rows) {
    if (r.kab) kabSet.add(r.kab)
    if (r.kec) kecSet.add(r.kec)
    if (r.desa) desaSet.add(r.desa)
    if (r.petugas) petugasSet.add(r.petugas)
    if (r.kategori) katSet.add(r.kategori)
    if (r.kec) kecCounts.set(r.kec, (kecCounts.get(r.kec) ?? 0) + 1)
    if (r.petugas)
      petugasCounts.set(r.petugas, (petugasCounts.get(r.petugas) ?? 0) + 1)
    if (r.kategori)
      katCounts.set(r.kategori, (katCounts.get(r.kategori) ?? 0) + 1)
    if (r.tindakLanjut === "PERBAIKI") totalPerbaiki += 1
    totalPekerjaDibayar += r.jumlahPekerjaDibayar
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
    totalPekerjaDibayar,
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
