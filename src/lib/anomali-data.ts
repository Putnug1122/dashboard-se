/**
 * Client-side loader for the "Anomali Data" page.
 *
 * The anomali data lives in the Postgres database. The server's sync
 * script (`server/scripts/sync-anomali.ts`) ingests the JSON dumps in
 * `src/data/{keluarga,usaha}/` on demand — the browser only ever talks
 * to our own API, not to those files.
 *
 * `tindakLanjut` is `null` until the user explicitly clicks one of the
 * action buttons. `BELUM` is the matching filter value. The two explicit
 * states are `REJECTED` ("rejected by admin") and `SOLVED`
 * ("solved by admin").
 */

export type TindakLanjut = "REJECTED" | "SOLVED"
export type TindakLanjutFilter = "BELUM" | TindakLanjut

export type AnomaliEntry = {
  id: string
  sourceType: "keluarga" | "usaha"
  anomaliNo: number
  anomaliTitle: string
  assignmentId: string | null
  namaTercantum: string | null
  linkFasih: string | null
  idPetugas: string | null
  email: string | null
  namaKecamatan: string | null
  namaDesa: string | null
  /** SLS code, e.g. "0001" — pairs with `kodeSubsls` for the full SLS code. */
  kodeSls: string | null
  /** SLS name, e.g. "DUSUN I". */
  namaSls: string | null
  /** Sub-SLS code, e.g. "00". */
  kodeSubsls: string | null
  /** PPL (pencacah) name responsible for this listing. */
  ppl: string | null
  /** PML (pengawas) name responsible for this listing. */
  pml: string | null
  namaTercantumResolved: string | null
  namaPetugas: string | null
  /** Assignment status alias from the datatable, e.g. "OPEN" / "DRAFT". */
  statusAssignment: string | null
  /** Numeric `assignmentStatusId` from the datatable. */
  statusAssignmentId: number | null
  tindakLanjut: TindakLanjut | null
  /**
   * `is_resolved` flag straight from the source JSON. Independent of
   * the user-controlled `tindakLanjut` status above: this is the
   * publisher's claim about whether the listing has been resolved.
   */
  isResolved: boolean
}

export type AnomaliList = {
  items: AnomaliEntry[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export type AnomaliSummary = {
  total: number
  totalKeluarga: number
  totalUsaha: number
  totalRejected: number
  totalSolved: number
  totalBelumDitindaklanjuti: number
  totalResolved: number
  totalUnresolved: number
  totalKecamatan: number
  topKecamatan: { name: string; count: number } | null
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

export type ListFilters = {
  q?: string
  kec?: string
  source?: "keluarga" | "usaha"
  status?: TindakLanjutFilter
  ppl?: string
  pml?: string
  /** Filter by the JSON's `is_resolved` flag. `undefined` = no filter. */
  isResolved?: boolean
  page?: number
  pageSize?: number
}

export async function fetchAnomaliList(filters: ListFilters): Promise<AnomaliList> {
  const qs = new URLSearchParams()
  if (filters.q) qs.set("q", filters.q)
  if (filters.kec && filters.kec !== "all") qs.set("kec", filters.kec)
  if (filters.source) qs.set("source", filters.source)
  if (filters.status) qs.set("status", filters.status)
  if (filters.ppl && filters.ppl !== "all") qs.set("ppl", filters.ppl)
  if (filters.pml && filters.pml !== "all") qs.set("pml", filters.pml)
  if (typeof filters.isResolved === "boolean")
    qs.set("isResolved", String(filters.isResolved))
  if (filters.page) qs.set("page", String(filters.page))
  if (filters.pageSize) qs.set("pageSize", String(filters.pageSize))
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return api<AnomaliList>(`/api/anomali${suffix}`)
}

export async function fetchAnomaliSummary(): Promise<AnomaliSummary> {
  return api<AnomaliSummary>("/api/anomali/summary")
}

export async function fetchAnomaliKecamatan(): Promise<string[]> {
  const r = await api<{ items: string[] }>("/api/anomali/kecamatan")
  return r.items
}

export type AnomaliPetugas = {
  ppl: string[]
  pml: string[]
}

export async function fetchAnomaliPetugas(): Promise<AnomaliPetugas> {
  return api<AnomaliPetugas>("/api/anomali/petugas")
}

export async function setTindakLanjut(
  id: string,
  status: TindakLanjut
): Promise<{ anomaliId: string; status: TindakLanjut; updatedAt: string }> {
  return api(`/api/anomali/${encodeURIComponent(id)}/tindak-lanjut`, {
    method: "PUT",
    body: JSON.stringify({ status }),
  })
}
