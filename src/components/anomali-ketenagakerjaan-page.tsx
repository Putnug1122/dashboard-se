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
import { KpiCard } from "@/components/kpi-card"
import { fmtNum, pct as fmtPct } from "@/lib/format"
import {
  clearAnomaliKetenagakerjaanTindakLanjut,
  getAnomaliKetenagakerjaanFilterOptions,
  loadAnomaliKetenagakerjaanBundle,
  setAnomaliKetenagakerjaanTindakLanjut,
  type AnomaliKetenagakerjaanEntry,
  type AnomaliKetenagakerjaanSummary,
  type TindakLanjutKetenagakerjaan,
  type TindakLanjutKetenagakerjaanFilter,
} from "@/lib/anomali-ketenagakerjaan-data"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import {
  ArrowDown,
  ArrowUp,
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  ExternalLink,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Users,
} from "lucide-react"

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const
const NO_PETUGAS = "__UNKNOWN__"
type TindakLanjutFilterLocal = "all" | TindakLanjutKetenagakerjaanFilter

const DEFAULT_SUMMARY: AnomaliKetenagakerjaanSummary = {
  total: 0,
  totalKab: 0,
  totalKecamatan: 0,
  totalDesa: 0,
  totalPetugas: 0,
  totalKategori: 0,
  totalPerbaiki: 0,
  totalBelum: 0,
  totalPekerjaDibayar: 0,
  topKecamatan: null,
  topPetugas: null,
  topKategori: null,
}

export function AnomaliKetenagakerjaanPage() {
  const [kec, setKec] = useState<string>("all")
  const [kategori, setKategori] = useState<string>("all")
  const [petugas, setPetugas] = useState<string>("all")
  const [status, setStatus] = useState<TindakLanjutFilterLocal>("all")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(25)
  const [sortPekerja, setSortPekerja] = useState<"asc" | "desc" | null>(null)

  const [summary, setSummary] = useState<AnomaliKetenagakerjaanSummary>(DEFAULT_SUMMARY)
  const [allRows, setAllRows] = useState<AnomaliKetenagakerjaanEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = useState<Set<string>>(new Set())

  const filterOptions = useMemo(
    () => getAnomaliKetenagakerjaanFilterOptions(),
    []
  )

  const setKecAndReset = (v: string) => { setKec(v); setPage(1) }
  const setKategoriAndReset = (v: string) => { setKategori(v); setPage(1) }
  const setPetugasAndReset = (v: string) => { setPetugas(v); setPage(1) }
  const setStatusAndReset = (v: TindakLanjutFilterLocal) => { setStatus(v); setPage(1) }
  const setQueryAndReset = (v: string) => { setQuery(v); setPage(1) }
  const setPageSizeAndReset = (v: number) => { setPageSize(v); setPage(1) }
  const toggleSortPekerja = () => {
    setSortPekerja((prev) => (prev === "desc" ? "asc" : prev === "asc" ? null : "desc"))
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
      const { rows, summary: s } = await loadAnomaliKetenagakerjaanBundle()
      setAllRows(rows)
      setSummary(s)
      setLoadError(null)
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memuat data."
      setLoadError(msg)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      setLoading(true)
      void loadBundle().finally(() => {
        if (!cancelled) setLoading(false)
      })
    })
    return () => { cancelled = true }
  }, [loadBundle])

  const onRefresh = async () => {
    setRefreshing(true)
    try { await loadBundle() } finally { setRefreshing(false) }
  }

  const updateStatus = async (
    assignmentId: string,
    next: TindakLanjutKetenagakerjaan | null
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
        await setAnomaliKetenagakerjaanTindakLanjut(assignmentId, "PERBAIKI")
      } else {
        await clearAnomaliKetenagakerjaanTindakLanjut(assignmentId)
      }
      const prevStatus = current?.tindakLanjut
      if (prevStatus !== next) {
        setSummary((s) => {
          let totalPerbaiki = s.totalPerbaiki
          if (prevStatus === "PERBAIKI") totalPerbaiki = Math.max(0, totalPerbaiki - 1)
          if (next === "PERBAIKI") totalPerbaiki += 1
          return { ...s, totalPerbaiki, totalBelum: s.total - totalPerbaiki }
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
      const msg = err instanceof Error ? err.message : "Gagal menyimpan status."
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
    if (!kecFilter && !kategoriFilter && !petugasFilter && !statusFilter && !q)
      return allRows
    const out: AnomaliKetenagakerjaanEntry[] = []
    for (let i = 0; i < allRows.length; i++) {
      const r = allRows[i]
      if (kecFilter && r.kec !== kec) continue
      if (kategoriFilter && r.kategori !== kategori) continue
      if (petugasFilter) {
        if (isNone) { if (r.petugas) continue }
        else if (r.petugas !== petugas) continue
      }
      if (statusFilter) {
        if (wantBelum) { if (r.tindakLanjut !== null) continue }
        else if (r.tindakLanjut !== status) continue
      }
      if (q && !r.searchHaystack.includes(q)) continue
      out.push(r)
    }
    return out
  }, [allRows, kec, kategori, petugas, status, deferredQuery])

  const sorted = useMemo(() => {
    if (!sortPekerja) return filtered
    const s = [...filtered]
    s.sort((a, b) =>
      sortPekerja === "asc"
        ? a.jumlahPekerjaDibayar - b.jumlahPekerjaDibayar
        : b.jumlahPekerjaDibayar - a.jumlahPekerjaDibayar
    )
    return s
  }, [filtered, sortPekerja])

  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return sorted.slice(start, start + pageSize)
  }, [sorted, safePage, pageSize])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Anomali Ketenagakerjaan
            </h1>
            <p className="text-sm text-muted-foreground">
              Daftar anomali usaha dengan jumlah pekerja dibayar di atas ambang
              batas. Bersumber dari{" "}
              <span className="font-mono text-[11px]">
                src/data/ketenagakerjaan/*
              </span>{" "}
              ({summary.total > 0 ? `~${fmtNum(summary.total)}` : "..."} baris di
              Kabupaten Lebong). Status{" "}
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          title="Total Anomali"
          value={fmtNum(summary.total)}
          hint={`${fmtNum(summary.totalKab)} kab · ${fmtNum(summary.totalKecamatan)} kec · ${fmtNum(summary.totalDesa)} desa`}
          icon={<AlertTriangle className="size-4" />}
          tone="warning"
        />
        <KpiCard
          title="Sudah Diperbaiki"
          value={fmtNum(summary.totalPerbaiki)}
          hint={summary.total > 0 ? `${fmtPct(summary.totalPerbaiki / summary.total)} dari total` : "—"}
          icon={<CheckCircle2 className="size-4" />}
          tone="success"
        />
        <KpiCard
          title="Belum Diperbaiki"
          value={fmtNum(summary.totalBelum)}
          hint={summary.totalBelum > 0 ? "Menunggu tindak lanjut" : "Semua sudah diperbaiki"}
          icon={<CircleDashed className="size-4" />}
          tone="default"
        />
        <KpiCard
          title="Total Petugas"
          value={fmtNum(summary.totalPetugas)}
          hint={summary.topPetugas ? `Terbanyak: ${summary.topPetugas.name} (${fmtNum(summary.topPetugas.count)})` : "—"}
          icon={<Users className="size-4" />}
          tone="primary"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Total Pekerja"
          value={fmtNum(summary.totalPekerjaDibayar)}
          hint="Akumulasi jumlah_pekerja_dibayar"
          icon={<Briefcase className="size-4" />}
          tone="default"
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-base">Filter Anomali Ketenagakerjaan</CardTitle>
              <CardDescription>
                Saring anomali berdasarkan kecamatan, petugas (PPL), dan kategori.
                Lokasi ditampilkan sampai level SLS.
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
                <Filter className="mr-1 size-3.5" /> Reset filter
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <SearchInput value={query} onChange={setQueryAndReset} placeholder="Cari nama prelist, usaha, petugas, desa, SLS…" />
            <FilterSelect label="Kecamatan" value={kec} onChange={setKecAndReset} options={[
              { value: "all", label: "Semua kecamatan" },
              ...filterOptions.kec.map((k) => ({ value: k, label: k })),
            ]} />
            <FilterSelect label="Petugas (PPL)" value={petugas} onChange={setPetugasAndReset} options={[
              { value: "all", label: "Semua petugas" },
              { value: NO_PETUGAS, label: "— tanpa petugas" },
              ...filterOptions.petugas.map((p) => ({ value: p, label: p })),
            ]} />
            <FilterSelect label="Tindak Lanjut" value={status} onChange={(v) => setStatusAndReset(v as TindakLanjutFilterLocal)} options={[
              { value: "all", label: "Semua status" },
              { value: "BELUM", label: "Belum" },
              { value: "PERBAIKI", label: "Perbaiki" },
            ]} />
            <FilterSelect label="Kategori" value={kategori} onChange={setKategoriAndReset} options={[
              { value: "all", label: "Semua kategori" },
              ...filterOptions.kategori.map((k) => ({ value: k, label: k })),
            ]} />
            <PageSizeSelect value={pageSize} onChange={setPageSizeAndReset} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-base">Tabel Anomali Ketenagakerjaan</CardTitle>
              <CardDescription>
                {fmtNum(total)} baris
                {kec !== "all" && <> di Kec. <span className="font-semibold text-foreground">{kec}</span></>}
                {petugas !== "all" && <> · petugas <span className="font-semibold text-foreground">{petugas === NO_PETUGAS ? "(tanpa petugas)" : petugas}</span></>}
                {kategori !== "all" && <> · kategori <span className="font-semibold text-foreground">{kategori}</span></>}
                {status !== "all" && <> · tindak lanjut <span className="font-semibold text-foreground">{status === "BELUM" ? "belum" : "perbaiki"}</span></>}
                .
              </CardDescription>
            </div>
            <div className="text-muted-foreground flex items-center gap-1 text-xs">
              <Filter className="size-3.5" /> Klik tombol pada kolom Tindak Lanjut untuk mengubah status perbaiki/belum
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
              <KetenagakerjaanTable rows={pageRows} query={deferredQuery.trim().toLowerCase()} pending={pendingStatus} onTindakLanjut={updateStatus} sortPekerja={sortPekerja} onToggleSort={toggleSortPekerja} />
              <Pagination page={safePage} totalPages={totalPages} totalRows={total} pageSize={pageSize} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
      <label className="text-xs font-medium">Cari</label>
      <div className="relative">
        <Search className="text-muted-foreground absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-9 w-full pl-7" />
      </div>
    </div>
  )
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium">{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function PageSizeSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium">Baris per halaman</label>
      <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
        <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          {PAGE_SIZE_OPTIONS.map((n) => (
            <SelectItem key={n} value={String(n)}>{n}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function KetenagakerjaanTable({ rows, query, pending, onTindakLanjut, sortPekerja, onToggleSort }: { rows: AnomaliKetenagakerjaanEntry[]; query: string; pending: Set<string>; onTindakLanjut: (assignmentId: string, next: TindakLanjutKetenagakerjaan | null) => void; sortPekerja: "asc" | "desc" | null; onToggleSort: () => void }) {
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
          <KetenagakerjaanCard key={`${r.assignmentId}-${i}`} row={r} index={i} query={query} pending={pending.has(r.assignmentId)} onTindakLanjut={onTindakLanjut} />
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-md border sm:block">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2 text-left font-medium">#</th>
              <th className="px-3 py-2 text-left font-medium">Usaha</th>
              <th className="px-3 py-2 text-left font-medium">Lokasi</th>
              <th className="px-3 py-2 text-right font-medium">
                <button
                  type="button"
                  onClick={onToggleSort}
                  className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                >
                  Pekerja
                  {sortPekerja === "asc" ? <ArrowUp className="size-3" /> : sortPekerja === "desc" ? <ArrowDown className="size-3" /> : <ArrowDown className="size-3 opacity-30" />}
                </button>
              </th>
              <th className="px-3 py-2 text-left font-medium">Petugas</th>
              <th className="px-3 py-2 text-left font-medium">FASIH</th>
              <th className="px-3 py-2 text-left font-medium">Tindak Lanjut</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <KetenagakerjaanRow key={`${r.assignmentId}-${i}`} row={r} index={i} query={query} pending={pending.has(r.assignmentId)} onTindakLanjut={onTindakLanjut} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function rowMatches(row: AnomaliKetenagakerjaanEntry, query: string): boolean {
  if (!query) return false
  return row.searchHaystack.includes(query)
}

function KetenagakerjaanRow({ row, index, query, pending, onTindakLanjut }: { row: AnomaliKetenagakerjaanEntry; index: number; query: string; pending: boolean; onTindakLanjut: (assignmentId: string, next: TindakLanjutKetenagakerjaan | null) => void }) {
  const matched = rowMatches(row, query)
  return (
    <tr className={cn("border-t align-top", matched ? "bg-amber-50/60 hover:bg-amber-50 dark:bg-amber-950/20 dark:hover:bg-amber-950/30" : "hover:bg-muted/30")}>
      <td className="px-3 py-2 text-muted-foreground text-[11px] tabular-nums">{index + 1}</td>
      <td className="px-3 py-2">
        <span className="text-muted-foreground text-[11px]">{row.kategori || "—"}</span>
        {row.namaPrelist && <div className="text-muted-foreground mt-0.5 text-[11px] leading-snug font-medium">{row.namaPrelist}</div>}
        <div className="mt-0.5 text-sm leading-snug font-medium">{row.namaUsaha || <span className="text-muted-foreground italic">—</span>}</div>
      </td>
      <td className="px-3 py-2 text-xs">
        <div className="space-y-0.5">
          <div className="font-medium">{row.kec || "—"}</div>
          <div className="text-muted-foreground">{row.desa || "—"}</div>
          <div className="text-muted-foreground">{row.sls || "—"}</div>
          <div className="text-muted-foreground">{row.kab || "—"}</div>
        </div>
      </td>
      <td className="px-3 py-2 text-right text-xs tabular-nums">
        <span className="font-medium">{fmtNum(row.jumlahPekerjaDibayar)}</span>
      </td>
      <td className="px-3 py-2 text-xs">
        {row.petugas ? (
          <div className="inline-flex items-center gap-1">
            <Users className="text-muted-foreground size-3" />
            <span className="font-medium">{row.petugas}</span>
          </div>
        ) : (
          <span className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-zinc-300 px-2 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
            <Users className="size-3" /> tanpa petugas
          </span>
        )}
      </td>
      <td className="px-3 py-2">
        {row.linkAssignment ? (
          <a href={row.linkAssignment} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 text-xs hover:underline">
            Buka <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        )}
      </td>
      <td className="px-3 py-2">
        <TindakLanjutToggle row={row} pending={pending} onChange={onTindakLanjut} />
      </td>
    </tr>
  )
}

function TindakLanjutToggle({ row, pending, onChange }: { row: AnomaliKetenagakerjaanEntry; pending: boolean; onChange: (assignmentId: string, next: TindakLanjutKetenagakerjaan | null) => void }) {
  const status = row.tindakLanjut
  const isBelum = status === null
  const isPerbaiki = status === "PERBAIKI"
  return (
    <div className="flex flex-wrap items-center gap-1">
      {isBelum && (
        <span className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-zinc-300 px-2 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
          <CircleDashed className="size-3" /> Belum
        </span>
      )}
      <Button
        type="button"
        size="xs"
        variant={isPerbaiki ? "default" : "outline"}
        aria-pressed={isPerbaiki}
        onClick={() => onChange(row.assignmentId, isPerbaiki ? null : "PERBAIKI")}
        disabled={pending}
        className={cn("h-7 text-[11px]", isPerbaiki && "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-700", pending && "opacity-60")}
      >
        {isPerbaiki ? <CheckCircle2 className="size-3" /> : <CheckCircle2 className="size-3" />}
        {isPerbaiki ? "Sudah diperbaiki" : "Perbaiki"}
      </Button>
    </div>
  )
}

function KetenagakerjaanCard({ row, index, query, pending, onTindakLanjut }: { row: AnomaliKetenagakerjaanEntry; index: number; query: string; pending: boolean; onTindakLanjut: (assignmentId: string, next: TindakLanjutKetenagakerjaan | null) => void }) {
  const matched = rowMatches(row, query)
  return (
    <div className={cn("rounded-md border p-3", matched ? "border-amber-300 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/20" : "")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-[11px] tabular-nums">#{index + 1}</span>
            <span className="text-muted-foreground text-[11px]">{row.kategori || "—"}</span>
          </div>
          {row.namaPrelist && <div className="text-muted-foreground mt-1 text-[11px] leading-snug font-medium">{row.namaPrelist}</div>}
          <div className="mt-0.5 text-sm leading-snug font-medium">{row.namaUsaha || <span className="text-muted-foreground italic">—</span>}</div>
          <div className="mt-1 flex items-center gap-1 text-[11px]">
            {row.petugas ? (
              <span className="font-medium">{row.petugas}</span>
            ) : (
              <span className="text-muted-foreground">tanpa petugas</span>
            )}
          </div>
          <div className="text-muted-foreground mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
            <div>Kec. {row.kec || "—"}</div>
            <div>Desa {row.desa || "—"}</div>
            <div className="col-span-2">SLS {row.sls || "—"}</div>
            <div className="col-span-2">{row.kab || "—"}</div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
            <div>
              <div className="text-muted-foreground">Pekerja</div>
              <div className="font-medium tabular-nums">{fmtNum(row.jumlahPekerjaDibayar)}</div>
            </div>
            <div>
              <div className="text-muted-foreground">FASIH</div>
              <div className="font-medium">
                {row.linkAssignment ? (
                  <a href={row.linkAssignment} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 hover:underline">
                    Buka <ExternalLink className="size-3" />
                  </a>
                ) : <span className="text-muted-foreground">—</span>}
              </div>
            </div>
          </div>
          <div className="mt-3">
            <TindakLanjutToggle row={row} pending={pending} onChange={onTindakLanjut} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Pagination({ page, totalPages, totalRows, pageSize, onPageChange }: { page: number; totalPages: number; totalRows: number; pageSize: number; onPageChange: (p: number) => void }) {
  const first = totalRows === 0 ? 0 : (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, totalRows)
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className="text-muted-foreground">
        Menampilkan <span className="font-semibold text-foreground tabular-nums">{fmtNum(first)}–{fmtNum(last)}</span> dari <span className="tabular-nums">{fmtNum(totalRows)}</span> baris
        · Halaman <span className="font-semibold text-foreground tabular-nums">{page}</span> / <span className="tabular-nums">{totalPages}</span>
      </span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon-sm" onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Halaman sebelumnya">
          <ChevronLeft className="size-3.5" />
        </Button>
        <Button variant="outline" size="icon-sm" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages} aria-label="Halaman berikutnya">
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}
