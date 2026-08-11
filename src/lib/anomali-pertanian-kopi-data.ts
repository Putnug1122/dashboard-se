/**
 * Client-side loader for the "Kopi" tab of the "Anomali Pertanian" page.
 *
 * Sources data from `src/data/anomalikopi.csv`, loaded at build time via
 * Vite's `?raw` import. The file is committed alongside the app, so all
 * parsing/filtering/pagination happens in the browser.
 *
 * CSV columns (in order):
 *   assignment_id, nama_prelist, kab, kec, desa, sls, nama_usaha,
 *   kategori, petugas, luas_lahan_m2, pendapatan_usaha_aktual,
 *   biaya_produksi_tahunan, jumlah_pekerja_dibayar, Link Assignment
 *
 * Compared to the combined/padi CSV this file is missing the
 * `luas_lahan_hektar` and `ekspektasi_output` columns, so those fields
 * are set to 0 in the parsed entry.
 *
 * The "tindak lanjut" indicator is shared with the padi tab via the
 * same API (`/api/anomali-pertanian/perbaiki`) and stored in the same
 * DB table (`anomali_pertanian_tindak_lanjut`).
 */

import kopiCsv from "@/data/anomalikopi.csv?raw"

import {
  type AnomaliPertanianBundle,
  type AnomaliPertanianEntry,
  type AnomaliPertanianSummary,
  fetchAnomaliPertanianTindakLanjut,
} from "@/lib/anomali-pertanian-data"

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

type ParsedRow = Omit<AnomaliPertanianEntry, "tindakLanjut">

let csvCache: ParsedRow[] | null = null
let optionsCache: {
  kec: string[]
  kategori: string[]
  petugas: string[]
} | null = null

function parseCsvRows(): ParsedRow[] {
  if (csvCache) return csvCache
  const lines = kopiCsv.split(/\r?\n/)
  const out: ParsedRow[] = []
  const kecSet = new Set<string>()
  const katSet = new Set<string>()
  const petugasSet = new Set<string>()
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const c = splitCsvLine(line)
    if (c.length < 13) continue
    const kec = c[3] ?? ""
    const kategori = c[7] ?? ""
    const petugas = normalizeCell(c[8])
    if (kec) kecSet.add(kec)
    if (kategori) katSet.add(kategori)
    if (petugas) petugasSet.add(petugas)
    const luasLahanTahunan = parseNumberCell(c[9])
    const pendapatanUsahaTahunan = parseNumberCell(c[10])
    const biayaProduksiTahunan = parseNumberCell(c[11])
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
      luasLahanTahunan,
      luasLahanHektar: 0,
      pendapatanUsahaTahunan,
      ekspektasiOutput: 0,
      biayaProduksiTahunan,
      linkAssignment: c[13] ?? "",
      searchHaystack: [
        c[0],
        c[1],
        c[2],
        c[3],
        c[4],
        c[5],
        c[6],
        c[7],
        c[8],
      ]
        .join(" ")
        .toLowerCase(),
    })
  }
  csvCache = out
  optionsCache = {
    kec: Array.from(kecSet).sort((a, b) => a.localeCompare(b, "id-ID")),
    kategori: Array.from(katSet).sort((a, b) => a.localeCompare(b, "id-ID")),
    petugas: Array.from(petugasSet).sort((a, b) => a.localeCompare(b, "id-ID")),
  }
  return out
}

export function getAnomaliKopiFilterOptions() {
  parseCsvRows()
  return optionsCache!
}

export async function loadAnomaliKopiBundle(): Promise<AnomaliPertanianBundle> {
  const baseRows = parseCsvRows()
  const statusMap = await fetchAnomaliPertanianTindakLanjut()
  const rows: AnomaliPertanianEntry[] = baseRows.map((r) => ({
    ...r,
    tindakLanjut: statusMap.get(r.assignmentId) ?? null,
  }))
  return { rows, summary: computeKopiSummary(rows) }
}

function computeKopiSummary(
  rows: AnomaliPertanianEntry[]
): AnomaliPertanianSummary {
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
  let totalEkspektasiOutput = 0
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
    totalLuasLahanTahunan += r.luasLahanTahunan
    totalPendapatanTahunan += r.pendapatanUsahaTahunan
    totalBiayaProduksiTahunan += r.biayaProduksiTahunan
    totalEkspektasiOutput += r.ekspektasiOutput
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
    totalEkspektasiOutput,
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
