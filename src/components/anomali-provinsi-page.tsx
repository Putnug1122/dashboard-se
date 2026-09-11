import { useCallback, useEffect, useMemo, useState } from "react"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { KpiCard } from "@/components/kpi-card"
import { fmtNum, pct as fmtPct } from "@/lib/format"
import {
  anomaliStatusKey,
  buildFasihAssignmentUrl,
  clearAnomaliProvinsiTindakLanjut,
  loadAllAnomaliProvinsi,
  setAnomaliProvinsiTindakLanjut,
  uniqueSorted,
  type AnomaliExtraColumn,
  type AnomaliRow,
  type AnomaliType,
  type TindakLanjutProvinsi,
  type TindakLanjutProvinsiFilter,
} from "@/lib/anomali-provinsi-data"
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
  Loader2,
  RefreshCw,
  Search,
  User,
  Wrench,
  X,
} from "lucide-react"

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const
/** Sentinel value for the Pencacah filter that matches rows with no officer. */
const NO_PENCACAH = "__UNKNOWN__"
type TindakLanjutFilterLocal = "all" | TindakLanjutProvinsiFilter

type FilterState = {
  query: string
  kec: string
  pencacah: string
  status: TindakLanjutFilterLocal
  page: number
  pageSize: number
}

const DEFAULT_FILTER: FilterState = {
  query: "",
  kec: "all",
  pencacah: "all",
  status: "all",
  page: 1,
  pageSize: 25,
}

export function AnomaliProvinsiPage() {
  const [types, setTypes] = useState<AnomaliType[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<string>("")
  const [pendingStatus, setPendingStatus] = useState<Set<string>>(new Set())
  /**
   * Per-tab filter state so each anomaly keeps its own search / filter
   * context when the user switches back and forth. Falls back to
   * `DEFAULT_FILTER` for tabs the user hasn't visited yet.
   */
  const [filterStates, setFilterStates] = useState<
    Record<string, FilterState>
  >({})

  const load = useCallback(async () => {
    const data = await loadAllAnomaliProvinsi()
    setTypes(data)
    setLoadError(null)
  }, [])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      setLoading(true)
      void load().finally(() => {
        if (!cancelled) setLoading(false)
      })
    })
    return () => {
      cancelled = true
    }
  }, [load])

  /**
   * If the active tab points at a type that no longer exists (e.g. the
   * user refreshed and the CSV set changed), fall back to the first
   * type. Derived instead of set in an effect so we don't trigger a
   * cascading render.
   */
  const effectiveActiveTab = useMemo(() => {
    if (activeTab && types.some((t) => t.id === activeTab)) return activeTab
    return types[0]?.id ?? ""
  }, [activeTab, types])

  const onRefresh = async () => {
    setRefreshing(true)
    try {
      await load()
    } finally {
      setRefreshing(false)
    }
  }

  const getFilter = (tabId: string): FilterState =>
    filterStates[tabId] ?? DEFAULT_FILTER

  const setFilter = (
    tabId: string,
    updater: (prev: FilterState) => FilterState
  ) => {
    setFilterStates((prev) => ({
      ...prev,
      [tabId]: updater(prev[tabId] ?? DEFAULT_FILTER),
    }))
  }

  /**
   * Update the perbaiki flag for a (assignment, anomaly) pair. We patch
   * only the matching anomaly type's row and its running totals so the
   * UI stays consistent — other anomalies that share the same assignment
   * keep their own independent status.
   */
  const updateStatus = async (
    assignmentId: string,
    anomalyId: string,
    next: TindakLanjutProvinsi | null
  ) => {
    const key = anomaliStatusKey(assignmentId, anomalyId)
    let currentRow: AnomaliRow | null = null
    for (const t of types) {
      if (t.id !== anomalyId) continue
      const r = t.rows.find((r) => r.assignmentId === assignmentId)
      if (r) {
        currentRow = r
        break
      }
    }
    if (!currentRow) return
    if (currentRow.status === next) return

    setPendingStatus((prev) => {
      const s = new Set(prev)
      s.add(key)
      return s
    })

    // Optimistic update: patch only the type that owns this anomaly.
    setTypes((prev) =>
      prev.map((t) => {
        if (t.id !== anomalyId) return t
        const idx = t.rows.findIndex((r) => r.assignmentId === assignmentId)
        if (idx < 0) return t
        const prevStatus = t.rows[idx].status
        const rows = t.rows.slice()
        rows[idx] = { ...rows[idx], status: next }
        if (prevStatus === next) {
          return { ...t, rows }
        }
        let totalPerbaiki = t.summary.totalPerbaiki
        if (prevStatus === "PERBAIKI") totalPerbaiki = Math.max(0, totalPerbaiki - 1)
        if (next === "PERBAIKI") totalPerbaiki += 1
        return {
          ...t,
          rows,
          summary: {
            ...t.summary,
            totalPerbaiki,
            totalBelum: t.summary.total - totalPerbaiki,
          },
        }
      })
    )

    try {
      if (next === "PERBAIKI") {
        await setAnomaliProvinsiTindakLanjut(assignmentId, anomalyId, "PERBAIKI")
      } else {
        await clearAnomaliProvinsiTindakLanjut(assignmentId, anomalyId)
      }
    } catch (err) {
      // Roll back on error.
      setTypes((prev) =>
        prev.map((t) => {
          if (t.id !== anomalyId) return t
          const idx = t.rows.findIndex(
            (r) => r.assignmentId === assignmentId
          )
          if (idx < 0) return t
          const rows = t.rows.slice()
          rows[idx] = { ...rows[idx], status: currentRow!.status }
          return { ...t, rows }
        })
      )
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan status."
      toast.error(msg)
    } finally {
      setPendingStatus((prev) => {
        const s = new Set(prev)
        s.delete(key)
        return s
      })
    }
  }

  /**
   * Assignment → the set of anomalies it appears in. Used to render the
   * cross-reference badge so a user who fixes one anomaly knows the same
   * assignment still has other anomalies to review.
   */
  const crossRefMap = useMemo(() => {
    const m = new Map<string, { id: string; label: string }[]>()
    for (const t of types) {
      for (const r of t.rows) {
        const list = m.get(r.assignmentId) ?? []
        if (!list.some((x) => x.id === t.id)) {
          list.push({ id: t.id, label: t.tabLabel })
          m.set(r.assignmentId, list)
        }
      }
    }
    return m
  }, [types])

  const jumpToAssignment = (anomalyId: string, assignmentId: string) => {
    setActiveTab(anomalyId)
    setFilter(anomalyId, (prev) => ({
      ...prev,
      query: assignmentId,
      page: 1,
    }))
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Anomali Provinsi
            </h1>
            <p className="text-sm text-muted-foreground">
              Daftar anomali fatal error tingkat provinsi yang bersumber
              dari folder{" "}
              <span className="font-mono text-[11px]">
                src/data/fatal-error/
              </span>{" "}
              . Tiap berkas CSV ditampilkan pada tab tersendiri. Status{" "}
              <span className="font-semibold text-foreground">perbaiki</span>{" "}
              disimpan di basis data agar tetap konsisten antar sesi.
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

      {loadError ? (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          {loadError}
        </div>
      ) : null}

      {loading ? (
        <div className="text-muted-foreground flex items-center gap-2 rounded-md border border-dashed px-3 py-10 text-center text-sm">
          <Loader2 className="size-3.5 animate-spin" /> Memuat data…
        </div>
      ) : types.length === 0 ? (
        <div className="text-muted-foreground rounded-md border border-dashed px-3 py-10 text-center text-sm">
          Tidak ada berkas anomali di folder{" "}
          <span className="font-mono">src/data/fatal-error/</span>.
        </div>
      ) : (
        <Tabs
          value={effectiveActiveTab}
          onValueChange={setActiveTab}
          className="space-y-4"
        >
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <TabsList className="inline-flex h-auto flex-wrap items-center justify-start gap-1 p-1">
              {types.map((t) => (
                <TabsTrigger
                  key={t.id}
                  value={t.id}
                  className="h-8 px-2.5 py-1 text-xs sm:text-sm"
                >
                  {t.tabLabel}
                  <span className="text-muted-foreground ml-1.5 text-[10px] tabular-nums">
                    {fmtNum(t.summary.total)}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {types.map((t) => (
            <TabsContent key={t.id} value={t.id} className="space-y-4">
              <AnomaliTabContent
                type={t}
                filter={getFilter(t.id)}
                onFilterChange={(updater) => setFilter(t.id, updater)}
                pending={pendingStatus}
                onUpdateStatus={updateStatus}
                crossRef={crossRefMap}
                onJump={jumpToAssignment}
              />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </div>
  )
}

function AnomaliTabContent({
  type,
  filter,
  onFilterChange,
  pending,
  onUpdateStatus,
  crossRef,
  onJump,
}: {
  type: AnomaliType
  filter: FilterState
  onFilterChange: (updater: (prev: FilterState) => FilterState) => void
  pending: Set<string>
  onUpdateStatus: (
    assignmentId: string,
    anomalyId: string,
    next: TindakLanjutProvinsi | null
  ) => void
  crossRef: Map<string, { id: string; label: string }[]>
  onJump: (anomalyId: string, assignmentId: string) => void
}) {
  const { summary, rows, extraColumns, namaLabel } = type

  const handleUpdate = (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
  ) => onUpdateStatus(assignmentId, type.id, next)

  const kecOptions = useMemo(
    () => uniqueSorted(rows.map((r) => r.namaKecamatan)),
    [rows]
  )
  const pencacahOptions = useMemo(
    () => uniqueSorted(rows.map((r) => r.pencacah)),
    [rows]
  )

  const filtered = useMemo(() => {
    const q = filter.query.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter.kec !== "all" && r.namaKecamatan !== filter.kec) return false
      if (filter.pencacah !== "all") {
        const isNone = filter.pencacah === NO_PENCACAH
        if (isNone && r.pencacah) return false
        if (!isNone && r.pencacah !== filter.pencacah) return false
      }
      if (filter.status !== "all") {
        if (filter.status === "BELUM" && r.status !== null) return false
        if (filter.status !== "BELUM" && r.status !== filter.status)
          return false
      }
      if (q) {
        if (!rowMatches(r, q, extraColumns, namaLabel)) return false
      }
      return true
    })
  }, [rows, filter, extraColumns, namaLabel])

  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize))
  const safePage = Math.min(Math.max(1, filter.page), totalPages)
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * filter.pageSize
    return filtered.slice(start, start + filter.pageSize)
  }, [filtered, safePage, filter.pageSize])

  const hasFilter =
    filter.kec !== "all" ||
    filter.pencacah !== "all" ||
    filter.status !== "all" ||
    filter.query.trim().length > 0

  const resetFilter = () => onFilterChange(() => ({ ...DEFAULT_FILTER }))

  return (
    <>
      {type.description ? (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm leading-relaxed whitespace-pre-line text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
          {type.description}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          title="Total Anomali"
          value={fmtNum(summary.total)}
          hint={`${fmtNum(summary.totalKab)} kab · ${fmtNum(
            summary.totalKecamatan
          )} kec · ${fmtNum(summary.totalDesa)} desa`}
          icon={<AlertTriangle className="size-4" />}
          tone="warning"
        />
        <KpiCard
          title="Sudah Diperbaiki"
          value={fmtNum(summary.totalPerbaiki)}
          hint={
            summary.total > 0
              ? `${fmtPct(summary.totalPerbaiki / summary.total)} dari total`
              : "—"
          }
          icon={<CheckCircle2 className="size-4" />}
          tone="success"
        />
        <KpiCard
          title="Belum Diperbaiki"
          value={fmtNum(summary.totalBelum)}
          hint={
            summary.totalBelum > 0
              ? "Menunggu tindak lanjut"
              : "Semua sudah diperbaiki"
          }
          icon={<CircleDashed className="size-4" />}
          tone="default"
        />
        <KpiCard
          title="Total Pencacah"
          value={fmtNum(summary.totalPencacah)}
          hint={
            summary.topPencacah
              ? `Terbanyak: ${summary.topPencacah.name} (${fmtNum(
                  summary.topPencacah.count
                )})`
              : "—"
          }
          icon={<User className="size-4" />}
          tone="primary"
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-base">
                {type.fullTitle || type.tabLabel}
              </CardTitle>
              <CardDescription>
                Saring anomali berdasarkan kecamatan, pencacah (PPL), dan
                status tindak lanjut. Lokasi ditampilkan sampai level
                SLS/Subsls.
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
              value={filter.query}
              onChange={(v) =>
                onFilterChange((prev) => ({ ...prev, query: v, page: 1 }))
              }
              placeholder="Cari nama usaha/KK, pencacah, desa, SLS…"
            />
            <FilterSelect
              label="Kecamatan"
              value={filter.kec}
              onChange={(v) =>
                onFilterChange((prev) => ({ ...prev, kec: v, page: 1 }))
              }
              options={[
                { value: "all", label: "Semua kecamatan" },
                ...kecOptions.map((k) => ({ value: k, label: k })),
              ]}
            />
            <FilterSelect
              label="Pencacah (PPL)"
              value={filter.pencacah}
              onChange={(v) =>
                onFilterChange((prev) => ({
                  ...prev,
                  pencacah: v,
                  page: 1,
                }))
              }
              options={[
                { value: "all", label: "Semua pencacah" },
                { value: NO_PENCACAH, label: "— tanpa pencacah" },
                ...pencacahOptions.map((p) => ({ value: p, label: p })),
              ]}
            />
            <FilterSelect
              label="Tindak Lanjut"
              value={filter.status}
              onChange={(v) =>
                onFilterChange((prev) => ({
                  ...prev,
                  status: v as TindakLanjutFilterLocal,
                  page: 1,
                }))
              }
              options={[
                { value: "all", label: "Semua status" },
                { value: "BELUM", label: "Belum" },
                { value: "PERBAIKI", label: "Perbaiki" },
              ]}
            />
            <PageSizeSelect
              value={filter.pageSize}
              onChange={(v) =>
                onFilterChange((prev) => ({ ...prev, pageSize: v, page: 1 }))
              }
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
                {filter.kec !== "all" ? (
                  <>
                    {" "}
                    di Kec.{" "}
                    <span className="font-semibold text-foreground">
                      {filter.kec}
                    </span>
                  </>
                ) : null}
                {filter.pencacah !== "all" ? (
                  <>
                    {" "}
                    · pencacah{" "}
                    <span className="font-semibold text-foreground">
                      {filter.pencacah === NO_PENCACAH
                        ? "(tanpa pencacah)"
                        : filter.pencacah}
                    </span>
                  </>
                ) : null}
                {filter.status !== "all" ? (
                  <>
                    {" "}
                    · tindak lanjut{" "}
                    <span className="font-semibold text-foreground">
                      {filter.status === "BELUM" ? "belum" : "perbaiki"}
                    </span>
                  </>
                ) : null}
                .
              </CardDescription>
            </div>
            <div className="text-muted-foreground flex items-center gap-1 text-xs">
              <Filter className="size-3.5" /> Klik tombol pada kolom Tindak
              Lanjut untuk mengubah status perbaiki/belum
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <AnomaliProvinsiTable
            type={type}
            rows={pageRows}
            query={filter.query.trim().toLowerCase()}
            pending={pending}
            onTindakLanjut={handleUpdate}
            crossRef={crossRef}
            onJump={onJump}
          />
          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalRows={total}
            pageSize={filter.pageSize}
            onPageChange={(p) =>
              onFilterChange((prev) => ({ ...prev, page: p }))
            }
          />
        </CardContent>
      </Card>
    </>
  )
}

function rowMatches(
  row: AnomaliRow,
  query: string,
  extraColumns: AnomaliExtraColumn[],
  namaLabel: string
): boolean {
  const extraHay = extraColumns
    .map((c) => row.extras[c.key] ?? "")
    .join(" ")
  const hay = [
    row.assignmentId,
    row.kab,
    row.namaKab,
    row.kec,
    row.namaKecamatan,
    row.desa,
    row.namaDesa,
    row.sls,
    row.namaSls,
    row.subSls,
    row.subsls,
    row.pencacah,
    row.nama,
    namaLabel,
    row.catatan,
    extraHay,
  ]
    .join(" ")
    .toLowerCase()
  return hay.includes(query)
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

function AnomaliProvinsiTable({
  type,
  rows,
  query,
  pending,
  onTindakLanjut,
  crossRef,
  onJump,
}: {
  type: AnomaliType
  rows: AnomaliRow[]
  query: string
  pending: Set<string>
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
  ) => void
  crossRef: Map<string, { id: string; label: string }[]>
  onJump: (anomalyId: string, assignmentId: string) => void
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
        {rows.map((r, i) => (
          <AnomaliProvinsiCard
            key={`${r.assignmentId}-${i}`}
            type={type}
            row={r}
            index={i}
            query={query}
            pending={pending.has(anomaliStatusKey(r.assignmentId, type.id))}
            onTindakLanjut={onTindakLanjut}
            others={(crossRef.get(r.assignmentId) ?? []).filter(
              (x) => x.id !== type.id
            )}
            onJump={onJump}
          />
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-md border sm:block">
        <table className="w-full min-w-[1280px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2 text-left font-medium">#</th>
              <th className="px-3 py-2 text-left font-medium">
                {type.namaLabel}
              </th>
              <th className="px-3 py-2 text-left font-medium">Detail</th>
              <th className="px-3 py-2 text-left font-medium">Lokasi</th>
              <th className="px-3 py-2 text-left font-medium">SLS</th>
              <th className="px-3 py-2 text-left font-medium">Pencacah</th>
              <th className="px-3 py-2 text-left font-medium">FASIH</th>
              <th className="px-3 py-2 text-left font-medium">
                Tindak Lanjut
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <AnomaliProvinsiRow
                key={`${r.assignmentId}-${i}`}
                type={type}
                row={r}
                index={i}
                query={query}
                pending={pending.has(anomaliStatusKey(r.assignmentId, type.id))}
                onTindakLanjut={onTindakLanjut}
                others={(crossRef.get(r.assignmentId) ?? []).filter(
                  (x) => x.id !== type.id
                )}
                onJump={onJump}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AnomaliProvinsiRow({
  type,
  row,
  index,
  query,
  pending,
  onTindakLanjut,
  others,
  onJump,
}: {
  type: AnomaliType
  row: AnomaliRow
  index: number
  query: string
  pending: boolean
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
  ) => void
  others: { id: string; label: string }[]
  onJump: (anomalyId: string, assignmentId: string) => void
}) {
  const matched = rowMatches(
    row,
    query,
    type.extraColumns,
    type.namaLabel
  )
  const fasihUrl = buildFasihAssignmentUrl(row.assignmentId)
  return (
    <tr
      className={cn(
        "border-t align-top",
        matched
          ? "bg-amber-50/60 hover:bg-amber-50 dark:bg-amber-950/20 dark:hover:bg-amber-950/30"
          : "hover:bg-muted/30"
      )}
    >
      <td className="px-3 py-2 text-muted-foreground text-[11px] tabular-nums">
        {index + 1}
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <Badge
            variant="secondary"
            className="rounded-full bg-violet-100 px-2 py-0 text-[10px] font-semibold text-violet-700 uppercase dark:bg-violet-950 dark:text-violet-300"
          >
            <span className="inline-flex items-center gap-1">
              <Building2 className="size-3" />
              {type.namaLabel.includes("Usaha") ? "usaha" : "kk"}
            </span>
          </Badge>
        </div>
        <div className="mt-0.5 text-sm leading-snug font-medium">
          {row.nama || (
            <span className="text-muted-foreground italic">—</span>
          )}
        </div>
        {row.catatan ? (
          <div
            className="text-muted-foreground mt-0.5 line-clamp-2 text-[11px] italic"
            title={row.catatan}
          >
            “{row.catatan}”
          </div>
        ) : null}
        <AnomaliCrossref
          others={others}
          assignmentId={row.assignmentId}
          onJump={onJump}
        />
      </td>
      <td className="px-3 py-2 text-xs">
        <DetailCell row={row} columns={type.extraColumns} />
      </td>
      <td className="px-3 py-2 text-xs">
        <LokasiCell row={row} />
      </td>
      <td className="px-3 py-2 text-xs">
        <SlsCell row={row} />
      </td>
      <td className="px-3 py-2 text-xs">
        <PencacahCell value={row.pencacah} />
      </td>
      <td className="px-3 py-2">
        <a
          href={fasihUrl}
          target="_blank"
          rel="noreferrer"
          className="text-primary inline-flex items-center gap-1 text-xs hover:underline"
        >
          Buka <ExternalLink className="size-3" />
        </a>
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

function DetailCell({
  row,
  columns,
}: {
  row: AnomaliRow
  columns: AnomaliExtraColumn[]
}) {
  if (columns.length === 0) {
    return <span className="text-muted-foreground text-[11px]">—</span>
  }
  return (
    <div className="space-y-0.5">
      {columns.map((c) => {
        const v = row.extras[c.key]
        if (!v) return null
        return (
          <div key={c.key} className="text-[11px] leading-tight">
            <span className="text-muted-foreground">{c.label}:</span>{" "}
            <span className="font-medium">{v}</span>
          </div>
        )
      })}
    </div>
  )
}

function LokasiCell({ row }: { row: AnomaliRow }) {
  return (
    <div className="space-y-0.5">
      <div className="font-medium">{row.namaKecamatan || "—"}</div>
      <div className="text-muted-foreground">{row.namaDesa || "—"}</div>
      <div className="text-muted-foreground">{row.namaKab || "—"}</div>
    </div>
  )
}

function SlsCell({ row }: { row: AnomaliRow }) {
  return (
    <div className="space-y-0.5">
      <div className="font-medium">{row.namaSls || "—"}</div>
      <div className="text-muted-foreground tabular-nums">
        {row.subSls ? `subsls ${row.subSls}` : "—"}
      </div>
    </div>
  )
}

function PencacahCell({ value }: { value: string }) {
  if (!value) {
    return (
      <span
        className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-zinc-300 px-2 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
        title="Tidak ada pencacah"
      >
        <User className="size-3" />
        tanpa pencacah
      </span>
    )
  }
  return (
    <div className="inline-flex items-center gap-1">
      <User className="text-muted-foreground size-3" />
      <span className="font-medium">{value}</span>
    </div>
  )
}

/**
 * Cross-reference badge: shows the other anomaly tabs this assignment also
 * appears in, so a user who marks one anomaly fixed knows there are more to
 * review. Each chip jumps to the target tab pre-filtered to the assignment.
 */
function AnomaliCrossref({
  others,
  assignmentId,
  onJump,
}: {
  others: { id: string; label: string }[]
  assignmentId: string
  onJump: (anomalyId: string, assignmentId: string) => void
}) {
  if (others.length === 0) return null
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <span className="text-muted-foreground text-[10px]">Juga di:</span>
      {others.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onJump(o.id, assignmentId)}
          className="inline-flex h-5 items-center rounded-full border border-blue-200 bg-blue-50 px-1.5 text-[10px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300"
          title={`Lihat di ${o.label}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Perbaiki/belum toggle. Two visible states:
 *  - `null` (belum) — show a dashed "Belum" badge + a "Perbaiki" button
 *  - `PERBAIKI`     — show the "Perbaiki" button in its active style +
 *                     a "Batalkan" (revert) button
 * Clicking the active "Perbaiki" button reverts to "belum" via DELETE.
 */
function TindakLanjutToggle({
  row,
  pending,
  onChange,
}: {
  row: AnomaliRow
  pending: boolean
  onChange: (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
  ) => void
}) {
  const status = row.status
  const isBelum = status === null
  const isPerbaiki = status === "PERBAIKI"
  return (
    <div className="flex flex-wrap items-center gap-1">
      {isBelum ? (
        <span
          className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-zinc-300 px-2 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          title="Belum ada tindak lanjut"
        >
          <CircleDashed className="size-3" />
          Belum
        </span>
      ) : null}
      <Button
        type="button"
        size="xs"
        variant={isPerbaiki ? "default" : "outline"}
        aria-pressed={isPerbaiki}
        onClick={() =>
          onChange(row.assignmentId, isPerbaiki ? null : "PERBAIKI")
        }
        disabled={pending}
        className={cn(
          "h-7 text-[11px]",
          isPerbaiki &&
            "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-700",
          pending && "opacity-60"
        )}
      >
        {isPerbaiki ? (
          <CheckCircle2 className="size-3" />
        ) : (
          <Wrench className="size-3" />
        )}
        {isPerbaiki ? "Sudah diperbaiki" : "Perbaiki"}
      </Button>
    </div>
  )
}

function AnomaliProvinsiCard({
  type,
  row,
  index,
  query,
  pending,
  onTindakLanjut,
  others,
  onJump,
}: {
  type: AnomaliType
  row: AnomaliRow
  index: number
  query: string
  pending: boolean
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
  ) => void
  others: { id: string; label: string }[]
  onJump: (anomalyId: string, assignmentId: string) => void
}) {
  const matched = rowMatches(
    row,
    query,
    type.extraColumns,
    type.namaLabel
  )
  const fasihUrl = buildFasihAssignmentUrl(row.assignmentId)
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
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-[11px] tabular-nums">
              #{index + 1}
            </span>
            <Badge
              variant="secondary"
              className="rounded-full bg-violet-100 px-2 py-0 text-[10px] font-semibold text-violet-700 uppercase dark:bg-violet-950 dark:text-violet-300"
            >
              <span className="inline-flex items-center gap-1">
                <Building2 className="size-3" />
                {type.namaLabel.includes("Usaha") ? "usaha" : "kk"}
              </span>
            </Badge>
          </div>
          <div className="mt-1 text-sm leading-snug font-medium">
            {row.nama || (
              <span className="text-muted-foreground italic">—</span>
            )}
          </div>
          {row.catatan ? (
            <div
              className="text-muted-foreground mt-1 line-clamp-2 text-[11px] italic"
              title={row.catatan}
            >
              “{row.catatan}”
            </div>
          ) : null}
          <AnomaliCrossref
            others={others}
            assignmentId={row.assignmentId}
            onJump={onJump}
          />
          <div className="mt-1 flex items-center gap-1 text-[11px]">
            <PencacahCell value={row.pencacah} />
          </div>
          <div className="text-muted-foreground mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
            <div>Kec. {row.namaKecamatan || "—"}</div>
            <div>Desa {row.namaDesa || "—"}</div>
            <div>
              SLS {row.namaSls || "—"}
              {row.subSls ? ` (${row.subSls})` : ""}
            </div>
            <div>{row.namaKab || "—"}</div>
          </div>
          {type.extraColumns.length > 0 ? (
            <div className="mt-2 space-y-0.5 text-[11px]">
              {type.extraColumns.map((c) => {
                const v = row.extras[c.key]
                if (!v) return null
                return (
                  <div key={c.key} className="leading-tight">
                    <span className="text-muted-foreground">
                      {c.label}:
                    </span>{" "}
                    <span className="font-medium text-foreground">{v}</span>
                  </div>
                )
              })}
            </div>
          ) : null}
          <div className="mt-2">
            <a
              href={fasihUrl}
              target="_blank"
              rel="noreferrer"
              className="text-primary inline-flex items-center gap-1 text-xs hover:underline"
            >
              Buka FASIH <ExternalLink className="size-3" />
            </a>
          </div>
          <div className="mt-3">
            <TindakLanjutToggle
              row={row}
              pending={pending}
              onChange={onTindakLanjut}
            />
          </div>
        </div>
      </div>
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
