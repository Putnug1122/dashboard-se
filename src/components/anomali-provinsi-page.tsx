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
import { KpiCard } from "@/components/kpi-card"
import { fmtNum, pct as fmtPct } from "@/lib/format"
import {
  clearAnomaliProvinsiTindakLanjut,
  loadAnomaliProvinsiBundle,
  setAnomaliProvinsiTindakLanjut,
  uniqueSorted,
  type AnomaliProvinsiEntry,
  type AnomaliProvinsiSummary,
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

const DEFAULT_SUMMARY: AnomaliProvinsiSummary = {
  total: 0,
  totalKab: 0,
  totalKecamatan: 0,
  totalDesa: 0,
  totalPencacah: 0,
  totalKategori: 0,
  totalPerbaiki: 0,
  totalBelum: 0,
  topKecamatan: null,
  topPencacah: null,
  topKategori: null,
}

export function AnomaliProvinsiPage() {
  const [kec, setKec] = useState<string>("all")
  const [kategori, setKategori] = useState<string>("all")
  const [jenisUsaha, setJenisUsaha] = useState<string>("all")
  const [pencacah, setPencacah] = useState<string>("all")
  const [status, setStatus] = useState<TindakLanjutFilterLocal>("all")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(25)

  const [summary, setSummary] = useState<AnomaliProvinsiSummary>(DEFAULT_SUMMARY)
  const [allRows, setAllRows] = useState<AnomaliProvinsiEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = useState<Set<string>>(new Set())

  const setKecAndReset = (v: string) => {
    setKec(v)
    setPage(1)
  }
  const setKategoriAndReset = (v: string) => {
    setKategori(v)
    setPage(1)
  }
  const setJenisUsahaAndReset = (v: string) => {
    setJenisUsaha(v)
    setPage(1)
  }
  const setPencacahAndReset = (v: string) => {
    setPencacah(v)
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
    setJenisUsaha("all")
    setPencacah("all")
    setStatus("all")
    setQuery("")
    setPage(1)
  }

  const hasFilter =
    kec !== "all" ||
    kategori !== "all" ||
    jenisUsaha !== "all" ||
    pencacah !== "all" ||
    status !== "all" ||
    query.trim().length > 0

  const loadBundle = useCallback(async () => {
    try {
      const { rows, summary: s } = await loadAnomaliProvinsiBundle()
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
    next: TindakLanjutProvinsi | null
  ) => {
    const current = allRows.find((r) => r.assignmentId === assignmentId)
    if (current?.tindakLanjut === next) return
    setPendingStatus((prev) => {
      const s = new Set(prev)
      s.add(assignmentId)
      return s
    })
    // Optimistic update so the button reflects the click immediately.
    setAllRows((prev) =>
      prev.map((r) =>
        r.assignmentId === assignmentId ? { ...r, tindakLanjut: next } : r
      )
    )
    try {
      if (next === "PERBAIKI") {
        await setAnomaliProvinsiTindakLanjut(assignmentId, "PERBAIKI")
      } else {
        await clearAnomaliProvinsiTindakLanjut(assignmentId)
      }
      // Adjust the running totals so the cards stay in sync.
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
      // Roll back on error.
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

  const kecOptions = useMemo(
    () => uniqueSorted(allRows.map((r) => r.kec)),
    [allRows]
  )
  const kategoriOptions = useMemo(
    () => uniqueSorted(allRows.map((r) => r.kategori)),
    [allRows]
  )
  const jenisUsahaOptions = useMemo(
    () => uniqueSorted(allRows.map((r) => r.jenisUsahaValue)),
    [allRows]
  )
  const pencacahOptions = useMemo(
    () => uniqueSorted(allRows.map((r) => r.pencacah)),
    [allRows]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allRows.filter((r) => {
      if (kec !== "all" && r.kec !== kec) return false
      if (kategori !== "all" && r.kategori !== kategori) return false
      if (jenisUsaha !== "all" && r.jenisUsahaValue !== jenisUsaha) return false
      if (pencacah !== "all") {
        const isNone = pencacah === NO_PENCACAH
        if (isNone && r.pencacah) return false
        if (!isNone && r.pencacah !== pencacah) return false
      }
      if (status !== "all") {
        if (status === "BELUM" && r.tindakLanjut !== null) return false
        if (status !== "BELUM" && r.tindakLanjut !== status) return false
      }
      if (q) {
        const hay = [
          r.assignmentId,
          r.kab,
          r.kec,
          r.desa,
          r.sls,
          r.subsls,
          r.pencacah,
          r.namaKk,
          r.namaUsaha,
          r.jenisUsahaValue,
          r.kategori,
          r.assignmentStatusAlias,
        ]
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allRows, kec, kategori, jenisUsaha, pencacah, status, query])

  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  // Clamp the current page to a valid range so we don't render an empty
  // page after the user narrows the filter.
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
              Anomali Provinsi
            </h1>
            <p className="text-sm text-muted-foreground">
              Daftar anomali tingkat provinsi yang bersumber dari{" "}
              <span className="font-mono text-[11px]">anomali37.csv</span>{" "}
              (sampel usaha di Kabupaten Lebong). Status{" "}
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
              <CardTitle className="text-base">Filter Anomali Provinsi</CardTitle>
              <CardDescription>
                Saring anomali berdasarkan kecamatan, pencacah (PPL), kategori,
                dan jenis usaha. Lokasi ditampilkan sampai level SLS/Subsls.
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
              placeholder="Cari nama usaha, pencacah, desa, SLS…"
            />
            <FilterSelect
              label="Kecamatan"
              value={kec}
              onChange={setKecAndReset}
              options={[
                { value: "all", label: "Semua kecamatan" },
                ...kecOptions.map((k) => ({ value: k, label: k })),
              ]}
            />
            <FilterSelect
              label="Pencacah (PPL)"
              value={pencacah}
              onChange={setPencacahAndReset}
              options={[
                { value: "all", label: "Semua pencacah" },
                { value: NO_PENCACAH, label: "— tanpa pencacah" },
                ...pencacahOptions.map((p) => ({ value: p, label: p })),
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
                ...kategoriOptions.map((k) => ({ value: k, label: k })),
              ]}
            />
            <FilterSelect
              label="Jenis Usaha"
              value={jenisUsaha}
              onChange={setJenisUsahaAndReset}
              options={[
                { value: "all", label: "Semua jenis usaha" },
                ...jenisUsahaOptions.map((k) => ({ value: k, label: k })),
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
              <CardTitle className="text-base">Tabel Anomali Provinsi</CardTitle>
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
                {pencacah !== "all" ? (
                  <>
                    {" "}
                    · pencacah{" "}
                    <span className="font-semibold text-foreground">
                      {pencacah === NO_PENCACAH ? "(tanpa pencacah)" : pencacah}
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
                {jenisUsaha !== "all" ? (
                  <>
                    {" "}
                    · jenis usaha{" "}
                    <span className="font-semibold text-foreground">
                      {jenisUsaha}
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
              <AnomaliProvinsiTable
                rows={pageRows}
                query={query.trim().toLowerCase()}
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

function AnomaliProvinsiTable({
  rows,
  query,
  pending,
  onTindakLanjut,
}: {
  rows: AnomaliProvinsiEntry[]
  query: string
  pending: Set<string>
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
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
          <AnomaliProvinsiCard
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
        <table className="w-full min-w-[1280px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2 text-left font-medium">#</th>
              <th className="px-3 py-2 text-left font-medium">Usaha / KK</th>
              <th className="px-3 py-2 text-left font-medium">Lokasi</th>
              <th className="px-3 py-2 text-left font-medium">SLS</th>
              <th className="px-3 py-2 text-left font-medium">Pencacah</th>
              <th className="px-3 py-2 text-left font-medium">FASIH</th>
              <th className="px-3 py-2 text-left font-medium">Tindak Lanjut</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <AnomaliProvinsiRow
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

function rowMatches(row: AnomaliProvinsiEntry, query: string): boolean {
  if (!query) return false
  return [
    row.assignmentId,
    row.kab,
    row.kec,
    row.desa,
    row.sls,
    row.subsls,
    row.pencacah,
    row.namaKk,
    row.namaUsaha,
    row.jenisUsahaValue,
    row.kategori,
    row.assignmentStatusAlias,
  ]
    .join(" ")
    .toLowerCase()
    .includes(query)
}

function AnomaliProvinsiRow({
  row,
  index,
  query,
  pending,
  onTindakLanjut,
}: {
  row: AnomaliProvinsiEntry
  index: number
  query: string
  pending: boolean
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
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
            className="rounded-full bg-violet-100 px-2 py-0 text-[10px] font-semibold text-violet-700 uppercase dark:bg-violet-950 dark:text-violet-300"
          >
            <span className="inline-flex items-center gap-1">
              <Building2 className="size-3" />
              usaha
            </span>
          </Badge>
          <span className="text-muted-foreground text-[11px] tabular-nums">
            jenis {row.jenisUsahaValue || "—"}
          </span>
        </div>
        <div className="mt-0.5 text-sm leading-snug font-medium">
          {row.namaUsaha || (
            <span className="text-muted-foreground italic">—</span>
          )}
        </div>
        {row.namaKk ? (
          <div className="text-muted-foreground mt-0.5 text-[11px]">
            a/n {row.namaKk}
          </div>
        ) : null}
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

function LokasiCell({ row }: { row: AnomaliProvinsiEntry }) {
  return (
    <div className="space-y-0.5">
      <div className="font-medium">{row.kec || "—"}</div>
      <div className="text-muted-foreground">{row.desa || "—"}</div>
      <div className="text-muted-foreground">{row.kab || "—"}</div>
    </div>
  )
}

function SlsCell({ row }: { row: AnomaliProvinsiEntry }) {
  return (
    <div className="space-y-0.5">
      <div className="font-medium">{row.sls || "—"}</div>
      <div className="text-muted-foreground tabular-nums">
        {row.subsls ? `subsls ${row.subsls}` : "—"}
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
  row: AnomaliProvinsiEntry
  pending: boolean
  onChange: (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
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

function AnomaliProvinsiCard({
  row,
  index,
  query,
  pending,
  onTindakLanjut,
}: {
  row: AnomaliProvinsiEntry
  index: number
  query: string
  pending: boolean
  onTindakLanjut: (
    assignmentId: string,
    next: TindakLanjutProvinsi | null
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
              className="rounded-full bg-violet-100 px-2 py-0 text-[10px] font-semibold text-violet-700 uppercase dark:bg-violet-950 dark:text-violet-300"
            >
              <span className="inline-flex items-center gap-1">
                <Building2 className="size-3" />
                usaha
              </span>
            </Badge>
          </div>
          <div className="mt-1 text-sm leading-snug font-medium">
            {row.namaUsaha || (
              <span className="text-muted-foreground italic">—</span>
            )}
          </div>
          {row.namaKk ? (
            <div className="mt-1 text-[11px]">
              <span className="text-muted-foreground">a/n: </span>
              <span className="font-medium">{row.namaKk}</span>
            </div>
          ) : null}
          <div className="mt-1 flex items-center gap-1 text-[11px]">
            <PencacahCell value={row.pencacah} />
          </div>
          <div className="text-muted-foreground mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
            <div>Kec. {row.kec || "—"}</div>
            <div>Desa {row.desa || "—"}</div>
            <div>
              SLS {row.sls || "—"}
              {row.subsls ? ` (${row.subsls})` : ""}
            </div>
            <div>Jenis {row.jenisUsahaValue || "—"}</div>
            <div className="col-span-2">{row.kab || "—"}</div>
            <div className="col-span-2">
              {row.linkAssignment ? (
                <a
                  href={row.linkAssignment}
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
