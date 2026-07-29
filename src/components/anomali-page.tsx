import { useCallback, useEffect, useState } from "react"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { KpiCard } from "@/components/kpi-card"
import { fmtNum, pct as fmtPct } from "@/lib/format"
import {
  fetchAnomaliKecamatan,
  fetchAnomaliList,
  fetchAnomaliPetugas,
  fetchAnomaliSummary,
  setTindakLanjut,
  type AnomaliEntry,
  type AnomaliSummary,
  type TindakLanjut,
  type TindakLanjutFilter,
} from "@/lib/anomali-data"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  ExternalLink,
  Filter,
  Home,
  Loader2,
  RefreshCw,
  Search,
  Wrench,
  X,
  XCircle,
} from "lucide-react"

type SourceFilter = "all" | "keluarga" | "usaha"
type TindakLanjutFilterLocal = "all" | TindakLanjutFilter
type IsResolvedFilter = "all" | "true" | "false"
/** Sentinel value for the PPL/PML dropdowns that matches rows with no officer assigned. */
const NO_PETUGAS = "__UNKNOWN__"

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const
const DEFAULT_SUMMARY: AnomaliSummary = {
  total: 0,
  totalKeluarga: 0,
  totalUsaha: 0,
  totalRejected: 0,
  totalSolved: 0,
  totalBelumDitindaklanjuti: 0,
  totalKecamatan: 0,
  topKecamatan: null,
}

export function AnomaliPage() {
  const [kecamatan, setKecamatan] = useState<string>("all")
  const [source, setSource] = useState<SourceFilter>("all")
  const [tindakFilter, setTindakFilter] =
    useState<TindakLanjutFilterLocal>("all")
  const [pplFilter, setPplFilter] = useState<string>("all")
  const [pmlFilter, setPmlFilter] = useState<string>("all")
  const [isResolvedFilter, setIsResolvedFilter] =
    useState<IsResolvedFilter>("false")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(25)

  const [summary, setSummary] = useState<AnomaliSummary>(DEFAULT_SUMMARY)
  const [kecamatanOptions, setKecamatanOptions] = useState<string[]>([])
  const [pplOptions, setPplOptions] = useState<string[]>([])
  const [pmlOptions, setPmlOptions] = useState<string[]>([])
  const [rows, setRows] = useState<AnomaliEntry[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = useState<Set<string>>(new Set())

  const setKecamatanAndReset = (v: string) => {
    setKecamatan(v)
    setPage(1)
  }
  const setSourceAndReset = (v: SourceFilter) => {
    setSource(v)
    setPage(1)
  }
  const setTindakFilterAndReset = (v: TindakLanjutFilterLocal) => {
    setTindakFilter(v)
    setPage(1)
  }
  const setPplFilterAndReset = (v: string) => {
    setPplFilter(v)
    setPage(1)
  }
  const setPmlFilterAndReset = (v: string) => {
    setPmlFilter(v)
    setPage(1)
  }
  const setIsResolvedFilterAndReset = (v: IsResolvedFilter) => {
    setIsResolvedFilter(v)
    setPage(1)
  }
  const setQueryAndReset = (v: string) => {
    setQuery(v)
    setPage(1)
  }
  const setPageSizeAndReset = (v: number) => {
    setPageSize(v)
    setPage(1)
  }

  const resetFilter = () => {
    setKecamatan("all")
    setSource("all")
    setTindakFilter("all")
    setPplFilter("all")
    setPmlFilter("all")
    setIsResolvedFilter("all")
    setQuery("")
    setPage(1)
  }

  const hasFilter =
    kecamatan !== "all" ||
    source !== "all" ||
    tindakFilter !== "all" ||
    pplFilter !== "all" ||
    pmlFilter !== "all" ||
    isResolvedFilter !== "all" ||
    query.trim().length > 0

  const loadSummary = useCallback(async () => {
    try {
      const s = await fetchAnomaliSummary()
      setSummary(s)
    } catch (err) {
      // Non-fatal: cards just show 0.
      console.error("[anomali] summary failed", err)
    }
  }, [])

  const loadList = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const r = await fetchAnomaliList({
          q: query.trim() || undefined,
          kec: kecamatan,
          source: source === "all" ? undefined : source,
          status: tindakFilter === "all" ? undefined : tindakFilter,
          ppl: pplFilter === "all" ? undefined : pplFilter,
          pml: pmlFilter === "all" ? undefined : pmlFilter,
          isResolved:
            isResolvedFilter === "all" ? undefined : isResolvedFilter === "true",
          page,
          pageSize,
        })
        if (signal?.aborted) return
        setRows(r.items)
        setTotal(r.total)
        setTotalPages(r.totalPages)
        setLoadError(null)
      } catch (err) {
        if (signal?.aborted) return
        const msg = err instanceof Error ? err.message : "Gagal memuat data."
        setLoadError(msg)
        toast.error(msg)
      }
    },
    [
      kecamatan,
      source,
      tindakFilter,
      pplFilter,
      pmlFilter,
      isResolvedFilter,
      query,
      page,
      pageSize,
    ]
  )

  useEffect(() => {
    let cancelled = false
    const ac = new AbortController()
    // Defer the entire effect body so we don't call setState synchronously
    // inside the effect (the linter treats that as a cascading render).
    queueMicrotask(() => {
      if (cancelled) return
      setLoading(true)
      loadList(ac.signal).finally(() => {
        if (!cancelled) setLoading(false)
      })
    })
    return () => {
      cancelled = true
      ac.abort()
    }
  }, [loadList])

  useEffect(() => {
    let cancelled = false
    // Defer so the initial effect doesn't cascade renders.
    queueMicrotask(() => {
      if (!cancelled) void loadSummary()
    })
    return () => {
      cancelled = true
    }
  }, [loadSummary])

  // Build the kecamatan filter list once at mount, plus every time the
  // user refreshes (a sync can introduce new kecamatan).
  const loadKecamatan = useCallback(async () => {
    try {
      const names = await fetchAnomaliKecamatan()
      setKecamatanOptions(names)
    } catch (err) {
      console.error("[anomali] kecamatan list failed", err)
    }
  }, [])

  // PPL/PML option lists for the filter dropdowns. Loaded together with
  // kecamatan since a sync can introduce new officers.
  const loadPetugas = useCallback(async () => {
    try {
      const r = await fetchAnomaliPetugas()
      setPplOptions(r.ppl)
      setPmlOptions(r.pml)
    } catch (err) {
      console.error("[anomali] petugas list failed", err)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      void loadKecamatan()
    })
    return () => {
      cancelled = true
    }
  }, [loadKecamatan])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      void loadPetugas()
    })
    return () => {
      cancelled = true
    }
  }, [loadPetugas])

  const onRefresh = async () => {
    setRefreshing(true)
    try {
      await Promise.all([loadList(), loadSummary(), loadKecamatan(), loadPetugas()])
    } finally {
      setRefreshing(false)
    }
  }

  const updateStatus = async (id: string, next: TindakLanjut) => {
    const current = rows.find((r) => r.id === id)
    if (current?.tindakLanjut === next) return
    setPendingStatus((prev) => {
      const next = new Set(prev)
      next.add(id)
      return next
    })
    // Optimistic update so the button reflects the click immediately.
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, tindakLanjut: next } : r))
    )
    try {
      await setTindakLanjut(id, next)
      // Adjust the running totals so the cards stay in sync.
      const prevStatus = current?.tindakLanjut
      if (prevStatus !== next) {
        setSummary((s) => {
          let { totalRejected, totalSolved } = s
          if (prevStatus === "REJECTED")
            totalRejected = Math.max(0, totalRejected - 1)
          else if (prevStatus === "SOLVED")
            totalSolved = Math.max(0, totalSolved - 1)
          if (next === "REJECTED") totalRejected += 1
          else if (next === "SOLVED") totalSolved += 1
          return {
            ...s,
            totalRejected,
            totalSolved,
            totalBelumDitindaklanjuti: Math.max(
              0,
              s.total -
                totalRejected -
                totalSolved
            ),
          }
        })
      }
    } catch (err) {
      // Roll back on error.
      setRows((prev) =>
        prev.map((r) =>
          r.id === id && current ? { ...r, tindakLanjut: current.tindakLanjut } : r
        )
      )
      const msg = err instanceof Error ? err.message : "Gagal menyimpan status."
      toast.error(msg)
    } finally {
      setPendingStatus((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Anomali Data
            </h1>
            <p className="text-sm text-muted-foreground">
              Daftar anomali dari{" "}
              <span className="font-semibold text-foreground">Keluarga</span> &{" "}
              <span className="font-semibold text-foreground">Usaha</span> yang
              belum ditindaklanjuti, dipantau tindak-lanjutnya. Data dimuat
              dari basis data (sinkron dari folder{" "}
              <span className="font-mono text-[11px]">datatable</span>).
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing || loading}
            className="h-9"
          >
            {refreshing ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 size-3.5" />
            )}
            Muat ulang
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          title="Total Anomali"
          value={fmtNum(summary.total)}
          hint={`${fmtNum(summary.totalKeluarga)} keluarga · ${fmtNum(summary.totalUsaha)} usaha`}
          icon={<AlertTriangle className="size-4" />}
          tone="warning"
        />
        <KpiCard
          title="Belum Ditindaklanjuti"
          value={fmtNum(summary.totalBelumDitindaklanjuti)}
          hint={
            summary.totalBelumDitindaklanjuti > 0
              ? "Menunggu aksi"
              : "Semua sudah ditindaklanjuti"
          }
          icon={<CircleDashed className="size-4" />}
          tone="default"
        />
        <KpiCard
          title="Rejected by Admin"
          value={fmtNum(summary.totalRejected)}
          hint={hasFilter ? "Sesuai filter aktif" : "Seluruh data"}
          icon={<XCircle className="size-4" />}
          tone="warning"
        />
        <KpiCard
          title="Solved by Admin"
          value={fmtNum(summary.totalSolved)}
          hint={
            summary.total > 0
              ? `${fmtPct(
                  (summary.totalRejected + summary.totalSolved) /
                    summary.total
                )} selesai`
              : "—"
          }
          icon={<CheckCircle2 className="size-4" />}
          tone="success"
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-base">Filter Anomali</CardTitle>
              <CardDescription>
                Saring anomali berdasarkan kecamatan, jenis data, dan status
                tindak lanjut. Lokasi ditampilkan sampai level SLS/Subsls, dan
                nama petugas (PPL & PML) yang bertanggung jawab diambil
                langsung dari data sumber (kolom{" "}
                <span className="font-mono text-[11px]">ppl</span> &{" "}
                <span className="font-mono text-[11px]">pml</span>).
              </CardDescription>
            </div>
            {hasFilter ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetFilter}
                className="h-9"
              >
                <X className="mr-1 size-3.5" /> Reset filter
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <SearchInput
              value={query}
              onChange={setQueryAndReset}
              placeholder="Cari judul, nama, kecamatan…"
            />
            <FilterSelect
              label="Kecamatan"
              value={kecamatan}
              onChange={setKecamatanAndReset}
              options={[
                { value: "all", label: "Semua kecamatan" },
                ...kecamatanOptions.map((k) => ({
                  value: k,
                  label: k,
                })),
              ]}
            />
            <FilterSelect
              label="Jenis Data"
              value={source}
              onChange={(v) => setSourceAndReset(v as SourceFilter)}
              options={[
                { value: "all", label: "Keluarga & Usaha" },
                { value: "keluarga", label: "Keluarga" },
                { value: "usaha", label: "Usaha" },
              ]}
            />
            <FilterSelect
              label="Tindak Lanjut"
              value={tindakFilter}
              onChange={(v) =>
                setTindakFilterAndReset(v as TindakLanjutFilterLocal)
              }
              options={[
                { value: "all", label: "Semua status" },
                { value: "BELUM", label: "Belum" },
                {
                  value: "REJECTED",
                  label: "Rejected by Admin",
                },
                { value: "SOLVED", label: "Solved by Admin" },
              ]}
            />
            <FilterSelect
              label="PPL"
              value={pplFilter}
              onChange={setPplFilterAndReset}
              options={[
                { value: "all", label: "Semua PPL" },
                { value: NO_PETUGAS, label: "— tanpa PPL" },
                ...pplOptions.map((p) => ({ value: p, label: p })),
              ]}
            />
            <FilterSelect
              label="PML"
              value={pmlFilter}
              onChange={setPmlFilterAndReset}
              options={[
                { value: "all", label: "Semua PML" },
                { value: NO_PETUGAS, label: "— tanpa PML" },
                ...pmlOptions.map((p) => ({ value: p, label: p })),
              ]}
            />
            <FilterSelect
              label="Status Resolved"
              value={isResolvedFilter}
              onChange={(v) =>
                setIsResolvedFilterAndReset(v as IsResolvedFilter)
              }
              options={[
                { value: "all", label: "Semua" },
                { value: "true", label: "Sudah resolved" },
                { value: "false", label: "Belum resolved" },
              ]}
            />
            <PageSizeSelect
              value={pageSize}
              onChange={setPageSizeAndReset}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-base">Tabel Anomali</CardTitle>
              <CardDescription>
                {fmtNum(total)} baris
                {kecamatan !== "all" ? (
                  <>
                    {" "}
                    di Kec.{" "}
                    <span className="font-semibold text-foreground">
                      {kecamatan}
                    </span>
                  </>
                ) : null}
                {source !== "all" ? (
                  <>
                    {" "}
                    · jenis{" "}
                    <span className="font-semibold text-foreground">
                      {source}
                    </span>
                  </>
                ) : null}
                {pplFilter !== "all" ? (
                  <>
                    {" "}
                    · PPL{" "}
                    <span className="font-semibold text-foreground">
                      {pplFilter === NO_PETUGAS ? "(tanpa PPL)" : pplFilter}
                    </span>
                  </>
                ) : null}
                {pmlFilter !== "all" ? (
                  <>
                    {" "}
                    · PML{" "}
                    <span className="font-semibold text-foreground">
                      {pmlFilter === NO_PETUGAS ? "(tanpa PML)" : pmlFilter}
                    </span>
                  </>
                ) : null}
                {isResolvedFilter !== "all" ? (
                  <>
                    {" "}
                    · resolved{" "}
                    <span className="font-semibold text-foreground">
                      {isResolvedFilter === "true"
                        ? "sudah"
                        : "belum"}
                    </span>
                  </>
                ) : null}
                .
              </CardDescription>
            </div>
            <div className="text-muted-foreground flex items-center gap-1 text-xs">
              <Filter className="size-3.5" /> Klik tombol pada kolom Aksi
              untuk mengubah status tindak lanjut
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loadError ? (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
              {loadError}
            </div>
          ) : null}
          {loading ? (
            <div className="text-muted-foreground flex items-center gap-2 rounded-md border border-dashed px-3 py-10 text-center text-sm">
              <Loader2 className="size-3.5 animate-spin" /> Memuat data…
            </div>
          ) : (
            <>
              <AnomaliTable
                rows={rows}
                query={query.trim().toLowerCase()}
                pending={pendingStatus}
                onTindakLanjut={updateStatus}
              />
              <Pagination
                page={page}
                totalPages={totalPages}
                totalRows={total}
                pageSize={pageSize}
                onPageChange={setPage}
              />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
}) {
  return (
    <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
      <label className="text-xs font-medium">Cari</label>
      <div className="relative">
        <Search className="text-muted-foreground absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="h-9 w-full pl-7"
        />
      </div>
    </div>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium">{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-9 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function PageSizeSelect({
  value,
  onChange,
}: {
  value: number
  onChange: (v: number) => void
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium">Baris per halaman</label>
      <Select
        value={String(value)}
        onValueChange={(v) => onChange(Number(v))}
      >
        <SelectTrigger className="h-9 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PAGE_SIZE_OPTIONS.map((n) => (
            <SelectItem key={n} value={String(n)}>
              {n}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function AnomaliTable({
  rows,
  query,
  pending,
  onTindakLanjut,
}: {
  rows: AnomaliEntry[]
  query: string
  pending: Set<string>
  onTindakLanjut: (id: string, next: TindakLanjut) => void
}) {
  if (rows.length === 0) {
    return (
      <div className="text-muted-foreground rounded-md border border-dashed px-3 py-10 text-center text-sm">
        Tidak ada anomali yang cocok dengan filter saat ini.
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <div className="space-y-2 sm:hidden">
        {rows.map((r) => (
          <AnomaliCard
            key={r.id}
            row={r}
            query={query}
            pending={pending.has(r.id)}
            onTindakLanjut={onTindakLanjut}
          />
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-md border sm:block">
        <table className="w-full min-w-[1080px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Anomali</th>
              <th className="px-3 py-2 text-left font-medium">
                Nama Tercantum
              </th>
              <th className="px-3 py-2 text-left font-medium">FASIH</th>
              <th className="px-3 py-2 text-left font-medium">Lokasi</th>
              <th className="px-3 py-2 text-left font-medium">Petugas</th>
              <th className="px-3 py-2 text-left font-medium">Tindak Lanjut</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <AnomaliRow
                key={r.id}
                row={r}
                query={query}
                pending={pending.has(r.id)}
                onTindakLanjut={onTindakLanjut}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AnomaliRow({
  row,
  query,
  pending,
  onTindakLanjut,
}: {
  row: AnomaliEntry
  query: string
  pending: boolean
  onTindakLanjut: (id: string, next: TindakLanjut) => void
}) {
  const matched =
    !!query &&
    [
      row.anomaliTitle,
      row.namaTercantumResolved ?? "",
      row.namaPetugas ?? "",
      row.ppl ?? "",
      row.pml ?? "",
      row.namaKecamatan ?? "",
      row.namaDesa ?? "",
      row.namaSls ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(query)
  return (
    <tr
      className={cn(
        "border-t align-top",
        matched
          ? "bg-amber-50/60 hover:bg-amber-50 dark:bg-amber-950/20 dark:hover:bg-amber-950/30"
          : "hover:bg-muted/30"
      )}
    >
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <SourceBadge source={row.sourceType} />
          <span className="text-muted-foreground text-[11px] tabular-nums">
            #{row.anomaliNo}
          </span>
          <ResolvedBadge isResolved={row.isResolved} />
        </div>
        <div className="mt-0.5 text-sm leading-snug font-medium">
          {row.anomaliTitle}
        </div>
        {row.namaDesa ? (
          <div className="text-muted-foreground mt-0.5 text-[11px]">
            Desa {row.namaDesa}
          </div>
        ) : null}
      </td>
      <td className="px-3 py-2 text-sm">
        {row.namaTercantumResolved ?? (
          <span className="text-muted-foreground italic">— belum ada</span>
        )}
      </td>
      <td className="px-3 py-2">
        {row.linkFasih ? (
          <a
            href={row.linkFasih}
            target="_blank"
            rel="noreferrer"
            className="text-primary inline-flex items-center gap-1 text-xs hover:underline"
          >
            Buka <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        )}
      </td>
      <td className="px-3 py-2 text-xs">
        <LokasiCell row={row} />
      </td>
      <td className="px-3 py-2 text-xs">
        <PetugasCell row={row} />
      </td>
      <td className="px-3 py-2">
        <TindakLanjutToggle
          row={row}
          pending={pending}
          onChange={onTindakLanjut}
        />
      </td>
    </tr>
  )
}

/**
 * Location column: kecamatan → desa → SLS (name + kode_sls.kode_subsls).
 * `korwil` is deliberately not shown/stored anywhere in this page.
 */
function LokasiCell({ row }: { row: AnomaliEntry }) {
  const hasSls = Boolean(row.namaSls || row.kodeSubsls || row.kodeSls)
  return (
    <div className="space-y-0.5">
      <div className="font-medium">
        {row.namaKecamatan ?? (
          <span className="text-muted-foreground italic">—</span>
        )}
      </div>
      <div className="text-muted-foreground">{row.namaDesa ?? "—"}</div>
      {hasSls ? (
        <div className="text-muted-foreground">
          SLS {row.namaSls ?? "—"}
          <span className="ml-1 tabular-nums">
            ({row.kodeSls ?? "—"}.{row.kodeSubsls ?? "—"})
          </span>
        </div>
      ) : null}
    </div>
  )
}

/**
 * Petugas column: PPL and PML responsible for the listing, taken directly
 * from the anomali row (`ppl` / `pml`). `korwil` is intentionally excluded.
 */
function PetugasCell({ row }: { row: AnomaliEntry }) {
  const ppl = row.ppl ?? row.namaPetugas
  return (
    <div className="space-y-0.5">
      <div>
        <span className="text-muted-foreground">PPL </span>
        {ppl ?? <span className="text-muted-foreground italic">—</span>}
      </div>
      <div>
        <span className="text-muted-foreground">PML </span>
        {row.pml ?? <span className="text-muted-foreground italic">—</span>}
      </div>
    </div>
  )
}

function AnomaliCard({
  row,
  query,
  pending,
  onTindakLanjut,
}: {
  row: AnomaliEntry
  query: string
  pending: boolean
  onTindakLanjut: (id: string, next: TindakLanjut) => void
}) {
  const matched =
    !!query &&
    [
      row.anomaliTitle,
      row.namaTercantumResolved ?? "",
      row.namaPetugas ?? "",
      row.ppl ?? "",
      row.pml ?? "",
      row.namaKecamatan ?? "",
      row.namaDesa ?? "",
      row.namaSls ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(query)
  return (
    <div
      className={cn(
        "rounded-md border p-3",
        matched
          ? "border-amber-300 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/20"
          : ""
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <SourceBadge source={row.sourceType} />
            <span className="text-muted-foreground text-[11px] tabular-nums">
              #{row.anomaliNo}
            </span>
            <ResolvedBadge isResolved={row.isResolved} />
          </div>
          <div className="mt-1 text-sm leading-snug font-medium">
            {row.anomaliTitle}
          </div>
          {row.namaTercantumResolved ? (
            <div className="mt-1 text-[11px]">
              <span className="text-muted-foreground">Nama: </span>
              <span className="font-medium">
                {row.namaTercantumResolved}
              </span>
            </div>
          ) : null}
          <div className="text-muted-foreground mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
            <div>Kec. {row.namaKecamatan ?? "—"}</div>
            <div>Desa {row.namaDesa ?? "—"}</div>
            <div>
              SLS {row.namaSls ?? "—"}
              {row.kodeSubsls ? ` (${row.kodeSls ?? "—"}.${row.kodeSubsls})` : ""}
            </div>
            <div>
              {row.linkFasih ? (
                <a
                  href={row.linkFasih}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary inline-flex items-center gap-1 hover:underline"
                >
                  FASIH <ExternalLink className="size-3" />
                </a>
              ) : (
                "FASIH —"
              )}
            </div>
            <div>PPL {row.ppl ?? row.namaPetugas ?? "—"}</div>
            <div>PML {row.pml ?? "—"}</div>
          </div>
        </div>
      </div>
      <div className="mt-3">
        <TindakLanjutToggle
          row={row}
          pending={pending}
          onChange={onTindakLanjut}
        />
      </div>
    </div>
  )
}

function SourceBadge({ source }: { source: "keluarga" | "usaha" }) {
  const isKeluarga = source === "keluarga"
  return (
    <Badge
      variant="secondary"
      className={cn(
        "rounded-full px-2 py-0 text-[10px] font-semibold uppercase",
        isKeluarga
          ? "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300"
          : "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
      )}
    >
      <span className="inline-flex items-center gap-1">
        {isKeluarga ? (
          <Home className="size-3" />
        ) : (
          <Building2 className="size-3" />
        )}
        {source}
      </span>
    </Badge>
  )
}

/**
 * Badge showing the `is_resolved` flag straight from the source JSON.
 * Distinct from the user-controlled `tindakLanjut` toggle on the right
 * of the row — this just reflects what the publisher claimed.
 */
function ResolvedBadge({ isResolved }: { isResolved: boolean }) {
  return (
    <Badge
      variant="secondary"
      title={
        isResolved
          ? "is_resolved = true (sumber JSON)"
          : "is_resolved = false (sumber JSON)"
      }
      className={cn(
        "rounded-full px-2 py-0 text-[10px] font-semibold uppercase",
        isResolved
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
          : "bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400"
      )}
    >
      <span className="inline-flex items-center gap-1">
        {isResolved ? (
          <CheckCircle2 className="size-3" />
        ) : (
          <CircleDashed className="size-3" />
        )}
        {isResolved ? "Resolved" : "Unresolved"}
      </span>
    </Badge>
  )
}

function TindakLanjutToggle({
  row,
  pending,
  onChange,
}: {
  row: AnomaliEntry
  pending: boolean
  onChange: (id: string, next: TindakLanjut) => void
}) {
  const status = row.tindakLanjut
  const isBelum = status === null
  const isRejected = status === "REJECTED"
  const isSolved = status === "SOLVED"
  return (
    <div className="flex flex-wrap items-center gap-1">
      {isBelum ? (
        <span
          className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-zinc-300 px-2 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          title="Belum ada tindak lanjut"
        >
          <CircleDashed className="size-3" />
          Belum
        </span>
      ) : null}
      <Button
        type="button"
        size="xs"
        variant={isRejected ? "default" : "outline"}
        aria-pressed={isRejected}
        onClick={() => onChange(row.id, "REJECTED")}
        disabled={pending}
        className={cn(
          "h-7 text-[11px]",
          isRejected &&
            "bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-700",
          pending && "opacity-60"
        )}
      >
        <XCircle className="size-3" />
        Rejected by Admin
      </Button>
      <Button
        type="button"
        size="xs"
        variant={isSolved ? "default" : "outline"}
        aria-pressed={isSolved}
        onClick={() => onChange(row.id, "SOLVED")}
        disabled={pending}
        className={cn(
          "h-7 text-[11px]",
          isSolved &&
            "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-700",
          pending && "opacity-60"
        )}
      >
        {isSolved ? (
          <CheckCircle2 className="size-3" />
        ) : (
          <Wrench className="size-3" />
        )}
        Solved by Admin
      </Button>
    </div>
  )
}

function Pagination({
  page,
  totalPages,
  totalRows,
  pageSize,
  onPageChange,
}: {
  page: number
  totalPages: number
  totalRows: number
  pageSize: number
  onPageChange: (p: number) => void
}) {
  const first = totalRows === 0 ? 0 : (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, totalRows)
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className="text-muted-foreground">
        Menampilkan{" "}
        <span className="font-semibold text-foreground tabular-nums">
          {fmtNum(first)}–{fmtNum(last)}
        </span>{" "}
        dari <span className="tabular-nums">{fmtNum(totalRows)}</span> baris
        · Halaman{" "}
        <span className="font-semibold text-foreground tabular-nums">
          {page}
        </span>{" "}
        / <span className="tabular-nums">{totalPages}</span>
      </span>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="size-3.5" />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}
