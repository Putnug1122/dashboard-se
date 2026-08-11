import { useCallback, useEffect, useMemo, useState, useDeferredValue } from "react"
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
  clearAnomaliPertanianTindakLanjut,
  getAnomaliPertanianFilterOptions,
  loadAnomaliPertanianBundle,
  setAnomaliPertanianTindakLanjut,
  type AnomaliPertanianEntry,
  type AnomaliPertanianSummary,
  type TindakLanjutPertanian,
  type TindakLanjutPertanianFilter,
} from "@/lib/anomali-pertanian-data"
import {
  getAnomaliKopiFilterOptions,
  loadAnomaliKopiBundle,
} from "@/lib/anomali-pertanian-kopi-data"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  ExternalLink,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Sprout,
  Target,
  User,
  Wallet,
  Wrench,
  X,
} from "lucide-react"

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const
const TABS = [
  { id: "padi", label: "Padi & Perkebunan" },
  { id: "kopi", label: "Kopi", disabled: true },
] as const
type AnomaliTab = (typeof TABS)[number]["id"]

/** Sentinel value for the Petugas filter that matches rows with no officer. */
const NO_PETUGAS = "__UNKNOWN__"
type TindakLanjutFilterLocal = "all" | TindakLanjutPertanianFilter

const DEFAULT_SUMMARY: AnomaliPertanianSummary = {
  total: 0,
  totalKab: 0,
  totalKecamatan: 0,
  totalDesa: 0,
  totalPetugas: 0,
  totalKategori: 0,
  totalPerbaiki: 0,
  totalBelum: 0,
  totalLuasLahanTahunan: 0,
  totalPendapatanTahunan: 0,
  totalBiayaProduksiTahunan: 0,
  totalEkspektasiOutput: 0,
  topKecamatan: null,
  topPetugas: null,
  topKategori: null,
}

function fmtCurrency(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "—"
  return "Rp " + n.toLocaleString("id-ID")
}

function fmtLuasLahan(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "—"
  return fmtNum(n) + " m²"
}

export function AnomaliPertanianPage() {
  const [tab, setTab] = useState<AnomaliTab>("padi")
  const [kec, setKec] = useState<string>("all")
  const [kategori, setKategori] = useState<string>("all")
  const [petugas, setPetugas] = useState<string>("all")
  const [status, setStatus] = useState<TindakLanjutFilterLocal>("all")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(25)

  const [summary, setSummary] = useState<AnomaliPertanianSummary>(DEFAULT_SUMMARY)
  const [allRows, setAllRows] = useState<AnomaliPertanianEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = useState<Set<string>>(new Set())

  const padiOptions = useMemo(() => getAnomaliPertanianFilterOptions(), [])
  const kopiOptions = useMemo(() => getAnomaliKopiFilterOptions(), [])
  const filterOptions = tab === "padi" ? padiOptions : kopiOptions

  const setKecAndReset = (v: string) => {
    setKec(v)
    setPage(1)
  }
  const setKategoriAndReset = (v: string) => {
    setKategori(v)
    setPage(1)
  }
  const setPetugasAndReset = (v: string) => {
    setPetugas(v)
    setPage(1)
  }
  const setStatusAndReset = (v: TindakLanjutFilterLocal) => {
    setStatus(v)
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
    setKec("all")
    setKategori("all")
    setPetugas("all")
    setStatus("all")
    setQuery("")
    setPage(1)
  }

  const hasFilter =
    kec !== "all" ||
    kategori !== "all" ||
    petugas !== "all" ||
    status !== "all" ||
    query.trim().length > 0

  const loadBundle = useCallback(async () => {
    try {
      const loader = tab === "padi" ? loadAnomaliPertanianBundle : loadAnomaliKopiBundle
      const { rows, summary: s } = await loader()
      setAllRows(rows)
      setSummary(s)
      setLoadError(null)
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memuat data."
      setLoadError(msg)
    }
  }, [tab])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      setLoading(true)
      void loadBundle().finally(() => {
        if (!cancelled) setLoading(false)
      })
    })
    return () => {
      cancelled = true
    }
  }, [loadBundle])

  const onRefresh = async () => {
    setRefreshing(true)
    try {
      await loadBundle()
    } finally {
      setRefreshing(false)
    }
  }

  const updateStatus = async (
    assignmentId: string,
    next: TindakLanjutPertanian | null
  ) => {
    const current = allRows.find((r) => r.assignmentId === assignmentId)
    if (current?.tindakLanjut === next) return
    setPendingStatus((prev) => {
      const s = new Set(prev)
      s.add(assignmentId)
      return s
    })
    setAllRows((prev) =>
      prev.map((r) =>
        r.assignmentId === assignmentId ? { ...r, tindakLanjut: next } : r
      )
    )
    try {
      if (next === "PERBAIKI") {
        await setAnomaliPertanianTindakLanjut(assignmentId, "PERBAIKI")
      } else {
        await clearAnomaliPertanianTindakLanjut(assignmentId)
      }
      const prevStatus = current?.tindakLanjut
      if (prevStatus !== next) {
        setSummary((s) => {
          let totalPerbaiki = s.totalPerbaiki
          if (prevStatus === "PERBAIKI") totalPerbaiki = Math.max(0, totalPerbaiki - 1)
          if (next === "PERBAIKI") totalPerbaiki += 1
          return {
            ...s,
            totalPerbaiki,
            totalBelum: s.total - totalPerbaiki,
          }
        })
      }
    } catch (err) {
      setAllRows((prev) =>
        prev.map((r) =>
          r.assignmentId === assignmentId && current
            ? { ...r, tindakLanjut: current.tindakLanjut }
            : r
        )
      )
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan status."
      toast.error(msg)
    } finally {
      setPendingStatus((prev) => {
        const s = new Set(prev)
        s.delete(assignmentId)
        return s
      })
    }
  }

  const deferredQuery = useDeferredValue(query)

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase()
    const kecFilter = kec !== "all"
    const kategoriFilter = kategori !== "all"
    const isNone = petugas === NO_PETUGAS
    const petugasFilter = petugas !== "all"
    const statusFilter = status !== "all"
    const wantBelum = status === "BELUM"
    if (
      !kecFilter &&
      !kategoriFilter &&
      !petugasFilter &&
      !statusFilter &&
      !q
    ) {
      return allRows
    }
    const out: AnomaliPertanianEntry[] = []
    for (let i = 0; i < allRows.length; i++) {
      const r = allRows[i]
      if (kecFilter && r.kec !== kec) continue
      if (kategoriFilter && r.kategori !== kategori) continue
      if (petugasFilter) {
        if (isNone) {
          if (r.petugas) continue
        } else if (r.petugas !== petugas) {
          continue
        }
      }
      if (statusFilter) {
        if (wantBelum) {
          if (r.tindakLanjut !== null) continue
        } else if (r.tindakLanjut !== status) {
          continue
        }
      }
      if (q && !r.searchHaystack.includes(q)) continue
      out.push(r)
    }
    return out
  }, [allRows, kec, kategori, petugas, status, deferredQuery])

  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, safePage, pageSize])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Anomali Pertanian
            </h1>
            <p className="text-sm text-muted-foreground">
              Daftar anomali usaha pertanian yang bersumber dari{" "}
              <span className="font-mono text-[11px]">
                {tab === "padi" ? "combined.csv" : "anomalikopi.csv"}
              </span>
              {tab === "padi"
                ? " (~3.000 baris di Kabupaten Lebong)"
                : ` (${summary.total} baris di Kabupaten Lebong)`}
              . Status{" "}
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

      <div className="flex items-center gap-1 rounded-lg border bg-muted/40 p-1 w-fit">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={"disabled" in t && t.disabled}
            onClick={() => {
              setTab(t.id)
              resetFilter()
            }}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              ("disabled" in t && t.disabled) && "cursor-not-allowed opacity-50",
              tab === t.id
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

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
          title="Total Petugas"
          value={fmtNum(summary.totalPetugas)}
          hint={
            summary.topPetugas
              ? `Terbanyak: ${summary.topPetugas.name} (${fmtNum(
                  summary.topPetugas.count
                )})`
              : "—"
          }
          icon={<User className="size-4" />}
          tone="primary"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Luas Lahan"
          value={fmtLuasLahan(summary.totalLuasLahanTahunan)}
          hint="Akumulasi luas_lahan_m² (tahunan)"
          icon={<Sprout className="size-4" />}
          tone="default"
        />
        <KpiCard
          title="Pendapatan Aktual"
          value={fmtCurrency(summary.totalPendapatanTahunan)}
          hint="Akumulasi pendapatan_usaha_aktual"
          icon={<Wallet className="size-4" />}
          tone="default"
        />
        <KpiCard
          title="Ekspektasi Output"
          value={fmtCurrency(summary.totalEkspektasiOutput)}
          hint="Akumulasi ekspektasi_output"
          icon={<Target className="size-4" />}
          tone="default"
        />
        <KpiCard
          title="Biaya Produksi"
          value={fmtCurrency(summary.totalBiayaProduksiTahunan)}
          hint="Akumulasi biaya_produksi_tahunan"
          icon={<Sprout className="size-4" />}
          tone="default"
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-base">Filter Anomali Pertanian</CardTitle>
              <CardDescription>
                Saring anomali berdasarkan kecamatan, petugas (PPL), dan
                kategori. Lokasi ditampilkan sampai level SLS.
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
              placeholder="Cari nama prelist, usaha, petugas, desa, SLS…"
            />
            <FilterSelect
              label="Kecamatan"
              value={kec}
              onChange={setKecAndReset}
              options={[
                { value: "all", label: "Semua kecamatan" },
                ...filterOptions.kec.map((k) => ({ value: k, label: k })),
              ]}
            />
            <FilterSelect
              label="Petugas (PPL)"
              value={petugas}
              onChange={setPetugasAndReset}
              options={[
                { value: "all", label: "Semua petugas" },
                { value: NO_PETUGAS, label: "— tanpa petugas" },
                ...filterOptions.petugas.map((p) => ({ value: p, label: p })),
              ]}
            />
            <FilterSelect
              label="Tindak Lanjut"
              value={status}
              onChange={(v) => setStatusAndReset(v as TindakLanjutFilterLocal)}
              options={[
                { value: "all", label: "Semua status" },
                { value: "BELUM", label: "Belum" },
                { value: "PERBAIKI", label: "Perbaiki" },
              ]}
            />
            <FilterSelect
              label="Kategori"
              value={kategori}
              onChange={setKategoriAndReset}
              options={[
                { value: "all", label: "Semua kategori" },
                ...filterOptions.kategori.map((k) => ({
                  value: k,
                  label: k,
                })),
              ]}
            />
            <PageSizeSelect value={pageSize} onChange={setPageSizeAndReset} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-base">Tabel Anomali Pertanian</CardTitle>
              <CardDescription>
                {fmtNum(total)} baris
                {kec !== "all" ? (
                  <>
                    {" "}
                    di Kec.{" "}
                    <span className="font-semibold text-foreground">
                      {kec}
                    </span>
                  </>
                ) : null}
                {petugas !== "all" ? (
                  <>
                    {" "}
                    · petugas{" "}
                    <span className="font-semibold text-foreground">
                      {petugas === NO_PETUGAS ? "(tanpa petugas)" : petugas}
                    </span>
                  </>
                ) : null}
                {kategori !== "all" ? (
                  <>
                    {" "}
                    · kategori{" "}
                    <span className="font-semibold text-foreground">
                      {kategori}
                    </span>
                  </>
                ) : null}
                {status !== "all" ? (
                  <>
                    {" "}
                    · tindak lanjut{" "}
                    <span className="font-semibold text-foreground">
                      {status === "BELUM" ? "belum" : "perbaiki"}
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
              <AnomaliPertanianTable
                rows={pageRows}
                query={deferredQuery.trim().toLowerCase()}
                pending={pendingStatus}
                onTindakLanjut={updateStatus}
              />
              <Pagination
                page={safePage}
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

function AnomaliPertanianTable({
  rows,
  query,
  pending,
  onTindakLanjut,
}: {
  rows: AnomaliPertanianEntry[]
  query: string
  pending: Set<string>
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutPertanian | null
  ) => void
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
          <AnomaliPertanianCard
            key={`${r.assignmentId}-${i}`}
            row={r}
            index={i}
            query={query}
            pending={pending.has(r.assignmentId)}
            onTindakLanjut={onTindakLanjut}
          />
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-md border sm:block">
        <table className="w-full min-w-[1400px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2 text-left font-medium">#</th>
              <th className="px-3 py-2 text-left font-medium">Usaha</th>
              <th className="px-3 py-2 text-left font-medium">Lokasi</th>
              <th className="px-3 py-2 text-left font-medium">Petugas</th>
              <th className="px-3 py-2 text-right font-medium">
                Luas Lahan (m²)
              </th>
              <th className="px-3 py-2 text-right font-medium">
                Pendapatan (Rp)
              </th>
              <th className="px-3 py-2 text-right font-medium">Biaya (Rp)</th>
              <th className="px-3 py-2 text-left font-medium">FASIH</th>
              <th className="px-3 py-2 text-left font-medium">Tindak Lanjut</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <AnomaliPertanianRow
                key={`${r.assignmentId}-${i}`}
                row={r}
                index={i}
                query={query}
                pending={pending.has(r.assignmentId)}
                onTindakLanjut={onTindakLanjut}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function rowMatches(row: AnomaliPertanianEntry, query: string): boolean {
  if (!query) return false
  return row.searchHaystack.includes(query)
}

function AnomaliPertanianRow({
  row,
  index,
  query,
  pending,
  onTindakLanjut,
}: {
  row: AnomaliPertanianEntry
  index: number
  query: string
  pending: boolean
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutPertanian | null
  ) => void
}) {
  const matched = rowMatches(row, query)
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
            className="rounded-full bg-emerald-100 px-2 py-0 text-[10px] font-semibold text-emerald-700 uppercase dark:bg-emerald-950 dark:text-emerald-300"
          >
            <span className="inline-flex items-center gap-1">
              <Sprout className="size-3" />
              pertanian
            </span>
          </Badge>
          <span className="text-muted-foreground text-[11px]">
            {row.kategori || "—"}
          </span>
        </div>
        {row.namaPrelist ? (
          <div className="text-muted-foreground mt-0.5 text-[11px] leading-snug font-medium">
            {row.namaPrelist}
          </div>
        ) : null}
        <div className="mt-0.5 text-sm leading-snug font-medium">
          {row.namaUsaha || (
            <span className="text-muted-foreground italic">—</span>
          )}
        </div>
      </td>
      <td className="px-3 py-2 text-xs">
        <LokasiCell row={row} />
      </td>
      <td className="px-3 py-2 text-xs">
        <PetugasCell value={row.petugas} />
      </td>
      <td className="px-3 py-2 text-right text-xs tabular-nums">
        <LuasCell
          m2={row.luasLahanTahunan}
          hektar={row.luasLahanHektar}
        />
      </td>
      <td className="px-3 py-2 text-right text-xs tabular-nums">
        <PendapatanCell
          aktual={row.pendapatanUsahaTahunan}
          ekspektasi={row.ekspektasiOutput}
        />
      </td>
      <td className="px-3 py-2 text-right text-xs tabular-nums">
        <CurrencyCell value={row.biayaProduksiTahunan} />
      </td>
      <td className="px-3 py-2">
        {row.linkAssignment ? (
          <a
            href={row.linkAssignment}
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

function LokasiCell({ row }: { row: AnomaliPertanianEntry }) {
  return (
    <div className="space-y-0.5">
      <div className="font-medium">{row.kec || "—"}</div>
      <div className="text-muted-foreground">{row.desa || "—"}</div>
      <div className="text-muted-foreground">{row.sls || "—"}</div>
      <div className="text-muted-foreground">{row.kab || "—"}</div>
    </div>
  )
}

function PetugasCell({ value }: { value: string }) {
  if (!value) {
    return (
      <span
        className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-zinc-300 px-2 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
        title="Tidak ada petugas"
      >
        <User className="size-3" />
        tanpa petugas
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

function LuasCell({ m2, hektar }: { m2: number; hektar: number }) {
  if (!m2 && !hektar) {
    return <span className="text-muted-foreground">—</span>
  }
  return (
    <div className="space-y-0.5">
      <div className="font-medium">{fmtNum(m2)}</div>
      {hektar ? (
        <div className="text-muted-foreground">{hektar} ha</div>
      ) : null}
    </div>
  )
}

function PendapatanCell({
  aktual,
  ekspektasi,
}: {
  aktual: number
  ekspektasi: number
}) {
  if (!aktual && !ekspektasi) {
    return <span className="text-muted-foreground">—</span>
  }
  return (
    <div className="space-y-0.5">
      <div className="font-medium">{aktual ? aktual.toLocaleString("id-ID") : "—"}</div>
      {ekspektasi ? (
        <div className="text-muted-foreground">
          exp {ekspektasi.toLocaleString("id-ID")}
        </div>
      ) : null}
    </div>
  )
}

function CurrencyCell({ value }: { value: number }) {
  if (!value) {
    return <span className="text-muted-foreground">—</span>
  }
  return (
    <div className="font-medium">{value.toLocaleString("id-ID")}</div>
  )
}

function TindakLanjutToggle({
  row,
  pending,
  onChange,
}: {
  row: AnomaliPertanianEntry
  pending: boolean
  onChange: (
    assignmentId: string,
    next: TindakLanjutPertanian | null
  ) => void
}) {
  const status = row.tindakLanjut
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

function AnomaliPertanianCard({
  row,
  index,
  query,
  pending,
  onTindakLanjut,
}: {
  row: AnomaliPertanianEntry
  index: number
  query: string
  pending: boolean
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutPertanian | null
  ) => void
}) {
  const matched = rowMatches(row, query)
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
              className="rounded-full bg-emerald-100 px-2 py-0 text-[10px] font-semibold text-emerald-700 uppercase dark:bg-emerald-950 dark:text-emerald-300"
            >
              <span className="inline-flex items-center gap-1">
                <Sprout className="size-3" />
                pertanian
              </span>
            </Badge>
            <span className="text-muted-foreground text-[11px]">
              {row.kategori || "—"}
            </span>
          </div>
          {row.namaPrelist ? (
            <div className="text-muted-foreground mt-1 text-[11px] leading-snug font-medium">
              {row.namaPrelist}
            </div>
          ) : null}
          <div className="mt-0.5 text-sm leading-snug font-medium">
            {row.namaUsaha || (
              <span className="text-muted-foreground italic">—</span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1 text-[11px]">
            <PetugasCell value={row.petugas} />
          </div>
          <div className="text-muted-foreground mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
            <div>Kec. {row.kec || "—"}</div>
            <div>Desa {row.desa || "—"}</div>
            <div className="col-span-2">SLS {row.sls || "—"}</div>
            <div className="col-span-2">{row.kab || "—"}</div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
            <div>
              <div className="text-muted-foreground">Luas (m²)</div>
              <div className="font-medium tabular-nums">
                {row.luasLahanTahunan
                  ? fmtNum(row.luasLahanTahunan)
                  : "—"}
              </div>
              {row.luasLahanHektar ? (
                <div className="text-muted-foreground tabular-nums">
                  {row.luasLahanHektar} ha
                </div>
              ) : null}
            </div>
            <div>
              <div className="text-muted-foreground">Pendapatan (Rp)</div>
              <div className="font-medium tabular-nums">
                {row.pendapatanUsahaTahunan
                  ? row.pendapatanUsahaTahunan.toLocaleString("id-ID")
                  : "—"}
              </div>
              {row.ekspektasiOutput ? (
                <div className="text-muted-foreground tabular-nums">
                  exp {row.ekspektasiOutput.toLocaleString("id-ID")}
                </div>
              ) : null}
            </div>
            <div>
              <div className="text-muted-foreground">Biaya (Rp)</div>
              <div className="font-medium tabular-nums">
                {row.biayaProduksiTahunan
                  ? row.biayaProduksiTahunan.toLocaleString("id-ID")
                  : "—"}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">FASIH</div>
              <div className="font-medium">
                {row.linkAssignment ? (
                  <a
                    href={row.linkAssignment}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary inline-flex items-center gap-1 hover:underline"
                  >
                    Buka <ExternalLink className="size-3" />
                  </a>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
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
