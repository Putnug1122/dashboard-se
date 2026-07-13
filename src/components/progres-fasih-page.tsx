import { useEffect, useMemo, useState } from "react"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/progress"
import { KpiCard } from "@/components/kpi-card"
import { fmtNum, pct as fmtPct } from "@/lib/format"
import regionCsv from "@/data/17.csv?raw"
import {
  aggregateStatuses,
  flattenPages,
  normalizeStatus,
  type RawUser,
  type StatusKey,
} from "@/lib/assignment-data"
import { parseRegionCsv, type RegionName } from "@/lib/region-csv"
import { useGithubAssignmentData } from "@/hooks/use-github-assignment-data"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { Cell, Legend, Pie, PieChart, ResponsiveContainer } from "recharts"
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  CloudOff,
  Loader2,
  RefreshCw,
  Search,
  Users,
} from "lucide-react"

type RegionRow = {
  regionCode: string
  region: RegionName | undefined
  total: number
  byStatus: Record<StatusKey, number>
}

type PplRow = {
  id: string
  userId: string
  name: string
  email: string
  pmlName: string
  pmlEmail: string
  total: number
  byStatus: Record<StatusKey, number>
  regions: RegionRow[]
  kecamatanSet: string[]
}

type PmlRow = {
  id: string
  userId: string
  name: string
  email: string
  total: number
  byStatus: Record<StatusKey, number>
  regions: RegionRow[]
  kecamatanSet: string[]
}

const PAGE_SIZE = 15
const PAYMENT_THRESHOLD = 0.4

type LayakKey = "all" | "yes" | "no"
type ProgressSortKey = "default" | "progress-desc" | "progress-asc"

function secondaryRatio(
  total: number,
  byStatus: Record<StatusKey, number>,
  isPml: boolean
): number {
  if (total <= 0) return 0
  if (isPml) return byStatus.approved / total
  return (byStatus.approved + byStatus.submitted) / total
}

function formatRelative(d: Date | null): string {
  if (!d) return "—"
  const diff = Date.now() - d.getTime()
  const sec = Math.round(diff / 1000)
  if (sec < 5) return "baru saja"
  if (sec < 60) return `${sec} detik lalu`
  const min = Math.round(sec / 60)
  if (min < 60) return `${min} menit lalu`
  const hr = Math.round(min / 60)
  if (hr < 24) return `${hr} jam lalu`
  const day = Math.round(hr / 24)
  if (day < 30) return `${day} hari lalu`
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function formatAbsolute(d: Date | null): string {
  if (!d) return "—"
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

type Tab = "ppl" | "pml"

export function ProgresFasihPage() {
  const regionMap = useMemo(() => parseRegionCsv(regionCsv), [])

  const { state, bundle, error, lastFetchedAt, refresh } =
    useGithubAssignmentData()

  // Resolve the data to use: prefer the GitHub bundle, fall back to local.
  const pengawasList = useMemo(
    () =>
      bundle
        ? (flattenPages(bundle.pengawas.data as never) as RawUser[])
        : ([] as RawUser[]),
    [bundle]
  )
  const pencacahList = useMemo(
    () =>
      bundle
        ? (flattenPages(bundle.pencacah.data as never) as RawUser[])
        : ([] as RawUser[]),
    [bundle]
  )

  const names = useMemo(
    () => (bundle ? buildNames(bundle.progress.data) : null),
    [bundle]
  )

  const pplGroups = useMemo(
    () => (names ? buildPplGroups(pencacahList, names, regionMap) : []),
    [pencacahList, names, regionMap]
  )

  const pmlGroups = useMemo(
    () => (names ? buildPmlGroups(pengawasList, names, regionMap) : []),
    [pengawasList, names, regionMap]
  )

  const [tab, setTab] = useState<Tab>("ppl")
  const [status, setStatus] = useState<StatusKey | "all">("all")
  const [kec, setKec] = useState<string>("all")
  const [pml, setPml] = useState<string>("all")
  const [layak, setLayak] = useState<LayakKey>("all")
  const [sort, setSort] = useState<ProgressSortKey>("default")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Progres FASIH
            </h1>
            <p className="text-sm text-muted-foreground">
              Status penugasan per petugas & lokasi —{" "}
              <span className="tabular-nums">
                {fmtNum(pplGroups.length)} PPL
              </span>{" "}
              di bawah{" "}
              <span className="tabular-nums">
                {fmtNum(pmlGroups.length)} PML
              </span>
            </p>
          </div>
          <SourceBadge
            state={state}
            sourceUpdatedAt={bundle ? bundle.latest : null}
            lastFetchedAt={lastFetchedAt}
            error={error}
            refresh={refresh}
            hasRemoteConfig={state !== "unconfigured"}
          />
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={(v: string) => {
          setTab(v as Tab)
          setPage(1)
          setExpanded(new Set())
        }}
      >
        <TabsList>
          <TabsTrigger value="ppl">PPL (Pencacah)</TabsTrigger>
          <TabsTrigger value="pml">PML (Pengawas)</TabsTrigger>
        </TabsList>
        <TabsContent value="ppl" className="space-y-4">
          <PplTab
            groups={pplGroups}
            pmlOptions={pmlGroups.map((g) => g.name).sort()}
            status={status}
            onStatusChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
            kec={kec}
            onKecChange={(v) => {
              setKec(v)
              setPage(1)
            }}
            pml={pml}
            onPmlChange={(v) => {
              setPml(v)
              setPage(1)
            }}
            layak={layak}
            onLayakChange={(v) => {
              setLayak(v)
              setPage(1)
            }}
            sort={sort}
            onSortChange={(v) => {
              setSort(v)
              setPage(1)
            }}
            query={query}
            onQueryChange={(v) => {
              setQuery(v)
              setPage(1)
            }}
            page={page}
            onPageChange={setPage}
            expanded={expanded}
            onToggle={toggle}
          />
        </TabsContent>
        <TabsContent value="pml" className="space-y-4">
          <PmlTab
            groups={pmlGroups}
            status={status}
            onStatusChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
            kec={kec}
            onKecChange={(v) => {
              setKec(v)
              setPage(1)
            }}
            layak={layak}
            onLayakChange={(v) => {
              setLayak(v)
              setPage(1)
            }}
            sort={sort}
            onSortChange={(v) => {
              setSort(v)
              setPage(1)
            }}
            query={query}
            onQueryChange={(v) => {
              setQuery(v)
              setPage(1)
            }}
            page={page}
            onPageChange={setPage}
            expanded={expanded}
            onToggle={toggle}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}

type FilterProps = {
  status: StatusKey | "all"
  onStatusChange: (v: StatusKey | "all") => void
  kec: string
  onKecChange: (v: string) => void
  pml?: string
  onPmlChange?: (v: string) => void
  layak: LayakKey
  onLayakChange: (v: LayakKey) => void
  sort: ProgressSortKey
  onSortChange: (v: ProgressSortKey) => void
  query: string
  onQueryChange: (v: string) => void
  page: number
  onPageChange: (p: number) => void
  expanded: Set<string>
  onToggle: (id: string) => void
}

function PplTab({
  groups,
  pmlOptions,
  pml,
  onPmlChange,
  ...fp
}: Omit<FilterProps, "pml" | "onPmlChange"> & {
  groups: PplRow[]
  pmlOptions: string[]
  pml: string
  onPmlChange: (v: string) => void
}) {
  const kecOptions = useMemo(
    () => Array.from(new Set(groups.flatMap((g) => g.kecamatanSet))).sort(),
    [groups]
  )

  const filtered = useMemo(
    () => filterPpl(groups, { ...fp, pml, query: fp.query }),
    [groups, fp.status, fp.kec, pml, fp.layak, fp.sort, fp.query]
  )

  const paged = useMemo(() => paginate(filtered, fp.page), [filtered, fp.page])

  return (
    <TabShell
      filtered={filtered}
      paged={paged}
      page={fp.page}
      onPageChange={fp.onPageChange}
      renderTable={(rows) => (
        <PplTable
          rows={rows as PplRow[]}
          query={fp.query.trim().toLowerCase()}
          expanded={fp.expanded}
          onToggle={fp.onToggle}
        />
      )}
      filters={
        <PplFilterBar
          {...fp}
          pml={pml}
          onPmlChange={onPmlChange}
          kecOptions={kecOptions}
          pmlOptions={pmlOptions}
        />
      }
    />
  )
}

function PmlTab({ groups, ...fp }: FilterProps & { groups: PmlRow[] }) {
  const kecOptions = useMemo(
    () => Array.from(new Set(groups.flatMap((g) => g.kecamatanSet))).sort(),
    [groups]
  )

  const filtered = useMemo(
    () => filterPml(groups, fp),
    // fp is captured as the source of truth; we list the leaves we read
    [groups, fp.status, fp.kec, fp.layak, fp.sort, fp.query]
  )

  const paged = useMemo(() => paginate(filtered, fp.page), [filtered, fp.page])

  return (
    <TabShell
      filtered={filtered}
      paged={paged}
      page={fp.page}
      onPageChange={fp.onPageChange}
      renderTable={(rows) => (
        <PmlTable
          rows={rows as PmlRow[]}
          query={fp.query.trim().toLowerCase()}
          expanded={fp.expanded}
          onToggle={fp.onToggle}
        />
      )}
      filters={<PmlFilterBar {...fp} kecOptions={kecOptions} />}
    />
  )
}

function TabShell<
  T extends { id: string; total: number; byStatus: Record<StatusKey, number> },
>({
  filtered,
  paged,
  page,
  onPageChange,
  renderTable,
  filters,
}: {
  filtered: T[]
  paged: T[]
  page: number
  onPageChange: (p: number) => void
  renderTable: (rows: T[]) => React.ReactNode
  filters: React.ReactNode
}) {
  const summary = useMemo(() => {
    const acc = {
      total: 0,
      open: 0,
      submitted: 0,
      rejected: 0,
      approved: 0,
      draft: 0,
      revoked: 0,
    }
    for (const r of filtered) {
      acc.total += r.total
      acc.open += r.byStatus.open
      acc.submitted += r.byStatus.submitted
      acc.rejected += r.byStatus.rejected
      acc.approved += r.byStatus.approved
      acc.draft += r.byStatus.draft
      acc.revoked += r.byStatus.revoked
    }
    return acc
  }, [filtered])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          title="Total Assignment"
          value={fmtNum(summary.total)}
          hint={`${fmtNum(filtered.length)} petugas terlihat`}
          icon={<ClipboardList className="size-4" />}
        />
        <KpiCard
          title="OPEN"
          value={fmtNum(summary.open)}
          hint={`${fmtPct(summary.total > 0 ? summary.open / summary.total : 0)} dari baris terlihat`}
          tone="primary"
          icon={<Activity className="size-4" />}
        />
        <KpiCard
          title="SUBMITTED + APPROVED"
          value={fmtNum(summary.submitted + summary.approved)}
          hint={`${fmtNum(summary.approved)} approved · ${fmtNum(summary.submitted)} submitted`}
          tone="success"
          icon={<CheckCircle2 className="size-4" />}
        />
        <KpiCard
          title="REJECTED + DRAFT"
          value={fmtNum(summary.rejected + summary.draft)}
          hint={`${fmtNum(summary.rejected)} rejected · ${fmtNum(summary.draft)} draft`}
          tone="danger"
          icon={<Users className="size-4" />}
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <CardTitle className="text-base">Filter Penugasan</CardTitle>
                <CardDescription>
                  Saring berdasarkan status, kecamatan, PML, atau cari
                  nama/email/lokasi.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block size-3 rounded-sm border-l-4 border-l-emerald-500 border bg-emerald-100/80 dark:bg-emerald-900/50" />
                  Layak dibayar (≥ 40%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block size-3 rounded-sm border bg-amber-100/80 dark:bg-amber-900/50" />
                  Hasil pencarian
                </span>
              </div>
            </div>
            {filters}
          </div>
        </CardHeader>
        <CardContent>
          {renderTable(paged)}
          <Pagination
            page={page}
            totalPages={totalPages}
            totalRows={filtered.length}
            onPageChange={onPageChange}
          />
        </CardContent>
      </Card>

      <SummaryCharts summary={summary} />
    </>
  )
}

function Pagination({
  page,
  totalPages,
  totalRows,
  onPageChange,
}: {
  page: number
  totalPages: number
  totalRows: number
  onPageChange: (p: number) => void
}) {
  return (
    <div className="mt-3 flex items-center justify-between gap-2 text-xs">
      <span className="text-muted-foreground">
        Halaman{" "}
        <span className="font-semibold text-foreground tabular-nums">
          {page}
        </span>{" "}
        dari <span className="tabular-nums">{totalPages}</span> —{" "}
        <span className="tabular-nums">{fmtNum(totalRows)}</span> baris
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

function paginate<T>(rows: T[], page: number): T[] {
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safe = Math.min(Math.max(1, page), totalPages)
  return rows.slice((safe - 1) * PAGE_SIZE, safe * PAGE_SIZE)
}

function filterPpl(
  groups: PplRow[],
  fp: {
    status: StatusKey | "all"
    kec: string
    pml: string
    layak: LayakKey
    sort: ProgressSortKey
    query: string
  }
): PplRow[] {
  const q = fp.query.trim().toLowerCase()
  const rows = groups.filter((g) => {
    if (fp.kec !== "all" && !g.kecamatanSet.includes(fp.kec)) return false
    if (fp.pml !== "all" && g.pmlName !== fp.pml) return false
    if (fp.status !== "all" && !g.byStatus[fp.status]) return false
    if (fp.layak !== "all") {
      const worth = secondaryRatio(g.total, g.byStatus, false) >= PAYMENT_THRESHOLD
      if (fp.layak === "yes" && !worth) return false
      if (fp.layak === "no" && worth) return false
    }
    if (q) {
      const hay = [
        g.name,
        g.email,
        g.pmlName,
        g.pmlEmail,
        ...g.regions.map(
          (r) =>
            `${r.region?.nmkec ?? ""} ${r.region?.nmdesa ?? ""} ${r.region?.nmsls ?? ""} ${r.region?.nmsubsls ?? ""} ${r.regionCode}`
        ),
      ]
      if (!hay.join(" ").toLowerCase().includes(q)) return false
    }
    return true
  })
  return sortByProgress(rows, fp.sort, false)
}

function filterPml(
  groups: PmlRow[],
  fp: {
    status: StatusKey | "all"
    kec: string
    layak: LayakKey
    sort: ProgressSortKey
    query: string
  }
): PmlRow[] {
  const q = fp.query.trim().toLowerCase()
  const rows = groups.filter((g) => {
    if (fp.kec !== "all" && !g.kecamatanSet.includes(fp.kec)) return false
    if (fp.status !== "all" && !g.byStatus[fp.status]) return false
    if (fp.layak !== "all") {
      const worth = secondaryRatio(g.total, g.byStatus, true) >= PAYMENT_THRESHOLD
      if (fp.layak === "yes" && !worth) return false
      if (fp.layak === "no" && worth) return false
    }
    if (q) {
      const hay = [
        g.name,
        g.email,
        ...g.regions.map(
          (r) =>
            `${r.region?.nmkec ?? ""} ${r.region?.nmdesa ?? ""} ${r.region?.nmsls ?? ""} ${r.region?.nmsubsls ?? ""} ${r.regionCode}`
        ),
      ]
      if (!hay.join(" ").toLowerCase().includes(q)) return false
    }
    return true
  })
  return sortByProgress(rows, fp.sort, true)
}

function sortByProgress<T extends { total: number; byStatus: Record<StatusKey, number> }>(
  rows: T[],
  sort: ProgressSortKey,
  isPml: boolean
): T[] {
  if (sort === "default") return rows
  const copy = rows.slice()
  copy.sort((a, b) => {
    const ra = secondaryRatio(a.total, a.byStatus, isPml)
    const rb = secondaryRatio(b.total, b.byStatus, isPml)
    return sort === "progress-desc" ? rb - ra : ra - rb
  })
  return copy
}

function PplFilterBar({
  status,
  onStatusChange,
  kec,
  onKecChange,
  pml,
  onPmlChange,
  layak,
  onLayakChange,
  sort,
  onSortChange,
  query,
  onQueryChange,
  kecOptions,
  pmlOptions,
}: {
  status: StatusKey | "all"
  onStatusChange: (v: StatusKey | "all") => void
  kec: string
  onKecChange: (v: string) => void
  pml: string
  onPmlChange: (v: string) => void
  layak: LayakKey
  onLayakChange: (v: LayakKey) => void
  sort: ProgressSortKey
  onSortChange: (v: ProgressSortKey) => void
  query: string
  onQueryChange: (v: string) => void
  kecOptions: string[]
  pmlOptions: string[]
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <div className="min-w-[200px] flex-[2]">
        <SearchInput
          value={query}
          onChange={onQueryChange}
          placeholder="Nama PPL, desa, SLS…"
        />
      </div>
      <div className="min-w-[150px] flex-1">
        <FilterSelect
          label="Status"
          value={status}
          onChange={(v) => onStatusChange(v as StatusKey | "all")}
          options={[
            { value: "all", label: "Semua status" },
            { value: "open", label: "OPEN" },
            { value: "submitted", label: "SUBMITTED" },
            { value: "rejected", label: "REJECTED" },
            { value: "approved", label: "APPROVED" },
            { value: "draft", label: "DRAFT" },
          ]}
        />
      </div>
      <div className="min-w-[150px] flex-1">
        <FilterSelect
          label="Kecamatan"
          value={kec}
          onChange={onKecChange}
          options={[
            { value: "all", label: "Semua kecamatan" },
            ...kecOptions.map((k) => ({ value: k, label: k })),
          ]}
        />
      </div>
      <div className="min-w-[150px] flex-1">
        <FilterSelect
          label="PML"
          value={pml}
          onChange={onPmlChange}
          options={[
            { value: "all", label: "Semua PML" },
            ...pmlOptions.map((p) => ({ value: p, label: p })),
          ]}
        />
      </div>
      <div className="min-w-[150px] flex-1">
        <FilterSelect
          label="Layak dibayar"
          value={layak}
          onChange={(v) => onLayakChange(v as LayakKey)}
          options={[
            { value: "all", label: "Semua" },
            { value: "yes", label: "Layak dibayar (≥ 40%)" },
            { value: "no", label: "Tidak layak" },
          ]}
        />
      </div>
      <div className="min-w-[160px] flex-1">
        <FilterSelect
          label="Urutkan progress"
          value={sort}
          onChange={(v) => onSortChange(v as ProgressSortKey)}
          options={[
            { value: "default", label: "Default" },
            { value: "progress-desc", label: "Progress tertinggi" },
            { value: "progress-asc", label: "Progress terendah" },
          ]}
        />
      </div>
    </div>
  )
}

function PmlFilterBar({
  status,
  onStatusChange,
  kec,
  onKecChange,
  layak,
  onLayakChange,
  sort,
  onSortChange,
  query,
  onQueryChange,
  kecOptions,
}: {
  status: StatusKey | "all"
  onStatusChange: (v: StatusKey | "all") => void
  kec: string
  onKecChange: (v: string) => void
  layak: LayakKey
  onLayakChange: (v: LayakKey) => void
  sort: ProgressSortKey
  onSortChange: (v: ProgressSortKey) => void
  query: string
  onQueryChange: (v: string) => void
  kecOptions: string[]
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <div className="min-w-[200px] flex-[2]">
        <SearchInput
          value={query}
          onChange={onQueryChange}
          placeholder="Nama PML, desa, SLS…"
        />
      </div>
      <div className="min-w-[150px] flex-1">
        <FilterSelect
          label="Status"
          value={status}
          onChange={(v) => onStatusChange(v as StatusKey | "all")}
          options={[
            { value: "all", label: "Semua status" },
            { value: "open", label: "OPEN" },
            { value: "submitted", label: "SUBMITTED" },
            { value: "rejected", label: "REJECTED" },
            { value: "approved", label: "APPROVED" },
            { value: "draft", label: "DRAFT" },
          ]}
        />
      </div>
      <div className="min-w-[150px] flex-1">
        <FilterSelect
          label="Kecamatan"
          value={kec}
          onChange={onKecChange}
          options={[
            { value: "all", label: "Semua kecamatan" },
            ...kecOptions.map((k) => ({ value: k, label: k })),
          ]}
        />
      </div>
      <div className="min-w-[150px] flex-1">
        <FilterSelect
          label="Layak dibayar"
          value={layak}
          onChange={(v) => onLayakChange(v as LayakKey)}
          options={[
            { value: "all", label: "Semua" },
            { value: "yes", label: "Layak dibayar (≥ 40%)" },
            { value: "no", label: "Tidak layak" },
          ]}
        />
      </div>
      <div className="min-w-[160px] flex-1">
        <FilterSelect
          label="Urutkan progress"
          value={sort}
          onChange={(v) => onSortChange(v as ProgressSortKey)}
          options={[
            { value: "default", label: "Default" },
            { value: "progress-desc", label: "Progress tertinggi" },
            { value: "progress-asc", label: "Progress terendah" },
          ]}
        />
      </div>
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
        <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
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

function PplTable({
  rows,
  query,
  expanded,
  onToggle,
}: {
  rows: PplRow[]
  query: string
  expanded: Set<string>
  onToggle: (id: string) => void
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-md border border-dashed px-3 py-10 text-center text-sm text-muted-foreground">
        Tidak ada PPL yang cocok dengan filter saat ini.
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {/* Mobile: stacked cards */}
      <div className="space-y-2 sm:hidden">
        {rows.map((g) => (
          <RoleCard
            key={g.id}
            id={g.id}
            name={g.name}
            email={g.email}
            metaName={g.pmlName}
            metaLabel="PML"
            kecamatanSet={g.kecamatanSet}
            total={g.total}
            byStatus={g.byStatus}
            regions={g.regions}
            query={query}
            expanded={expanded.has(g.id)}
            onToggle={() => onToggle(g.id)}
            isPml={false}
            matchCheck={(row, q) =>
              row.name.toLowerCase().includes(q) ||
              (row.metaName ?? "").toLowerCase().includes(q) ||
              row.kecamatanSet.some((k) => k.toLowerCase().includes(q))
            }
          />
        ))}
      </div>

      {/* Desktop/tablet: scrollable table */}
      <div className="hidden overflow-x-auto rounded-md border sm:block">
        <table className="w-full min-w-[920px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="w-8" />
              <th className="px-3 py-2 text-left font-medium">PPL</th>
              <th className="px-3 py-2 text-left font-medium">PML</th>
              <th className="px-3 py-2 text-left font-medium">Kecamatan</th>
              <th className="px-3 py-2 text-right font-medium">Total</th>
              <th className="px-3 py-2 text-right font-medium">OPEN</th>
              <th className="px-3 py-2 text-right font-medium">SUB</th>
              <th className="px-3 py-2 text-right font-medium">REJ</th>
              <th className="px-3 py-2 text-right font-medium">APR</th>
              <th className="px-3 py-2 text-right font-medium">DRF</th>
              <th className="px-3 py-2 text-left font-medium">Progress</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <RoleTableRows
                key={g.id}
                name={g.name}
                email={g.email}
                metaName={g.pmlName}
                metaFallback="—"
                kecamatanSet={g.kecamatanSet}
                total={g.total}
                byStatus={g.byStatus}
                regions={g.regions}
                query={query}
                expanded={expanded.has(g.id)}
                onToggle={() => onToggle(g.id)}
                isPml={false}
                matchCheck={(g, q) =>
                  g.name.toLowerCase().includes(q) ||
                  (g.pmlName ?? "").toLowerCase().includes(q) ||
                  g.kecamatanSet.some((k) => k.toLowerCase().includes(q))
                }
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function PmlTable({
  rows,
  query,
  expanded,
  onToggle,
}: {
  rows: PmlRow[]
  query: string
  expanded: Set<string>
  onToggle: (id: string) => void
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-md border border-dashed px-3 py-10 text-center text-sm text-muted-foreground">
        Tidak ada PML yang cocok dengan filter saat ini.
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {/* Mobile: stacked cards */}
      <div className="space-y-2 sm:hidden">
        {rows.map((g) => (
          <RoleCard
            key={g.id}
            id={g.id}
            name={g.name}
            email={g.email}
            metaName={undefined}
            metaLabel="PML"
            kecamatanSet={g.kecamatanSet}
            total={g.total}
            byStatus={g.byStatus}
            regions={g.regions}
            query={query}
            expanded={expanded.has(g.id)}
            onToggle={() => onToggle(g.id)}
            isPml
            matchCheck={(row, q) => row.name.toLowerCase().includes(q)}
          />
        ))}
      </div>

      {/* Desktop/tablet: scrollable table */}
      <div className="hidden overflow-x-auto rounded-md border sm:block">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
            <tr>
              <th className="w-8" />
              <th className="px-3 py-2 text-left font-medium">PML</th>
              <th className="px-3 py-2 text-left font-medium">Kecamatan</th>
              <th className="px-3 py-2 text-right font-medium">Total</th>
              <th className="px-3 py-2 text-right font-medium">OPEN</th>
              <th className="px-3 py-2 text-right font-medium">SUB</th>
              <th className="px-3 py-2 text-right font-medium">REJ</th>
              <th className="px-3 py-2 text-right font-medium">APR</th>
              <th className="px-3 py-2 text-right font-medium">DRF</th>
              <th className="px-3 py-2 text-left font-medium">Progress</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <RoleTableRows
                key={g.id}
                name={g.name}
                email={g.email}
                metaName={undefined}
                metaFallback="—"
                kecamatanSet={g.kecamatanSet}
                total={g.total}
                byStatus={g.byStatus}
                regions={g.regions}
                query={query}
                expanded={expanded.has(g.id)}
                onToggle={() => onToggle(g.id)}
                isPml
                matchCheck={(g, q) => g.name.toLowerCase().includes(q)}
                hideMetaCol
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function RoleTableRows({
  name,
  email,
  metaName,
  metaFallback,
  kecamatanSet,
  total,
  byStatus,
  regions,
  query,
  expanded,
  onToggle,
  matchCheck,
  hideMetaCol,
  isPml,
}: {
  name: string
  email: string
  metaName: string | undefined
  metaFallback: string
  kecamatanSet: string[]
  total: number
  byStatus: Record<StatusKey, number>
  regions: RegionRow[]
  query: string
  expanded: boolean
  onToggle: () => void
  matchCheck: (
    g: { name: string; pmlName?: string; kecamatanSet: string[] },
    q: string
  ) => boolean
  hideMetaCol?: boolean
  isPml?: boolean
}) {
  const approvedRatio = total > 0 ? byStatus.approved / total : 0
  const submittedApprovedRatio =
    total > 0 ? (byStatus.approved + byStatus.submitted) / total : 0
  const secondaryRatio = isPml ? approvedRatio : submittedApprovedRatio
  const worthToPay = secondaryRatio >= PAYMENT_THRESHOLD
  const matched =
    !!query && matchCheck({ name, pmlName: metaName, kecamatanSet }, query)
  return (
    <>
      <tr
        className={
          matched
            ? "border-t bg-amber-100/70 hover:bg-amber-100 dark:bg-amber-900/40 dark:hover:bg-amber-900/60"
            : worthToPay
              ? "border-t border-l-4 border-l-emerald-500 bg-emerald-100/80 hover:bg-emerald-100 dark:border-l-emerald-400 dark:bg-emerald-900/50 dark:hover:bg-emerald-900/70"
              : "border-t hover:bg-muted/30"
        }
      >
        <td className="px-2 py-2 align-middle">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onToggle}
            aria-label={expanded ? "Tutup detail" : "Buka detail"}
            className="size-7"
          >
            {expanded ? (
              <ChevronUp className="size-3.5" />
            ) : (
              <ChevronDown className="size-3.5" />
            )}
          </Button>
        </td>
        <td className="px-3 py-2">
          <div className="font-medium">{name}</div>
          <div className="truncate text-[11px] text-muted-foreground">
            {email}
          </div>
        </td>
        {hideMetaCol ? null : (
          <td className="px-3 py-2 text-xs text-muted-foreground">
            {metaName ?? metaFallback}
          </td>
        )}
        <td className="px-3 py-2 text-xs text-muted-foreground">
          {kecamatanSet.length > 0 ? (
            <span>
              {kecamatanSet.slice(0, 2).join(", ")}
              {kecamatanSet.length > 2 ? (
                <span className="text-muted-foreground/70">
                  {" "}
                  +{kecamatanSet.length - 2}
                </span>
              ) : null}
            </span>
          ) : (
            "—"
          )}
        </td>
        <td className="px-3 py-2 text-right font-semibold tabular-nums">
          {fmtNum(total)}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">
          {fmtNum(byStatus.open)}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">
          {fmtNum(byStatus.submitted)}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">
          {fmtNum(byStatus.rejected)}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">
          {fmtNum(byStatus.approved)}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">
          {fmtNum(byStatus.draft)}
        </td>
        <td className="px-3 py-2 align-top">
          <div className="flex flex-col gap-1.5">
            <Progress
              value={
                total > 0
                  ? (byStatus.approved +
                      byStatus.submitted +
                      byStatus.rejected +
                      byStatus.draft) /
                    total
                  : 0
              }
              showLabel
              className="min-w-28"
            />
            <div className="text-muted-foreground flex items-center gap-1.5 text-[10px]">
              <span className="w-16 shrink-0">
                {isPml ? "Approved" : "Submitted+Approved"}
              </span>
              <Progress value={secondaryRatio} className="min-w-28 flex-1" />
              <span className="w-10 text-right tabular-nums">
                {fmtPct(secondaryRatio)}
              </span>
            </div>
          </div>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t bg-muted/30">
          <td colSpan={hideMetaCol ? 10 : 11} className="px-3 py-3">
            <RegionTable regions={regions} />
          </td>
        </tr>
      ) : null}
    </>
  )
}

function RoleCard({
  name,
  email,
  metaName,
  metaLabel,
  kecamatanSet,
  total,
  byStatus,
  regions,
  query,
  expanded,
  onToggle,
  matchCheck,
  isPml,
}: {
  id: string
  name: string
  email: string
  metaName: string | undefined
  metaLabel: string
  kecamatanSet: string[]
  total: number
  byStatus: Record<StatusKey, number>
  regions: RegionRow[]
  query: string
  expanded: boolean
  onToggle: () => void
  matchCheck: (
    g: { name: string; metaName?: string; kecamatanSet: string[] },
    q: string
  ) => boolean
  isPml?: boolean
}) {
  const matched = !!query && matchCheck({ name, metaName, kecamatanSet }, query)
  const approvedRatio = total > 0 ? byStatus.approved / total : 0
  const submittedApprovedRatio =
    total > 0 ? (byStatus.approved + byStatus.submitted) / total : 0
  const secondaryRatio = isPml ? approvedRatio : submittedApprovedRatio
  const worthToPay = secondaryRatio >= PAYMENT_THRESHOLD
  return (
    <div
      className={
        matched
          ? "rounded-md border border-amber-300 bg-amber-100/70 dark:border-amber-700 dark:bg-amber-900/40"
          : worthToPay
            ? "rounded-md border-l-4 border-l-emerald-500 border-emerald-300 bg-emerald-100/80 dark:border-l-emerald-400 dark:border-emerald-800 dark:bg-emerald-900/50"
            : "rounded-md border"
      }
    >
      <button
        type="button"
        onClick={onToggle}
        aria-label={expanded ? "Tutup detail" : "Buka detail"}
        className="flex w-full flex-col gap-2 p-3 text-left"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{name}</div>
            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {email}
            </div>
            {metaName ? (
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {metaLabel} {metaName}
              </div>
            ) : null}
            {kecamatanSet.length > 0 ? (
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                Kec. {kecamatanSet.slice(0, 2).join(", ")}
                {kecamatanSet.length > 2 ? (
                  <span className="text-muted-foreground/70">
                    {" "}
                    +{kecamatanSet.length - 2}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="text-right text-[11px] tabular-nums">
            <div className="text-muted-foreground">Total</div>
            <div className="font-semibold">{fmtNum(total)}</div>
          </div>
        </div>
        <div className="grid grid-cols-5 gap-1 text-center text-[10px]">
          <StatusMini label="OPEN" value={byStatus.open} tone="sky" />
          <StatusMini label="SUB" value={byStatus.submitted} tone="amber" />
          <StatusMini label="REJ" value={byStatus.rejected} tone="rose" />
          <StatusMini label="APR" value={byStatus.approved} tone="emerald" />
          <StatusMini label="DRF" value={byStatus.draft} tone="zinc" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Progress
              value={
                total > 0
                  ? (byStatus.approved +
                      byStatus.submitted +
                      byStatus.rejected +
                      byStatus.draft) /
                    total
                  : 0
              }
              className="flex-1"
            />
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
              {fmtPct(
                total > 0
                  ? (byStatus.approved +
                      byStatus.submitted +
                      byStatus.rejected +
                      byStatus.draft) /
                    total
                  : 0
              )}
            </span>
            {expanded ? (
              <ChevronUp className="size-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            )}
          </div>
          <div className="text-muted-foreground flex items-center gap-2 text-[10px]">
            <span className="w-24 shrink-0">
              {isPml ? "Approved" : "Submitted+Approved"}
            </span>
            <Progress value={secondaryRatio} className="flex-1" />
            <span className="w-10 shrink-0 text-right tabular-nums">
              {fmtPct(secondaryRatio)}
            </span>
          </div>
        </div>
      </button>
      {expanded ? (
        <div className="border-t p-2">
          <RegionTable regions={regions} />
        </div>
      ) : null}
    </div>
  )
}

function StatusMini({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: "sky" | "amber" | "rose" | "emerald" | "zinc"
}) {
  const cls =
    tone === "sky"
      ? "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300"
      : tone === "amber"
        ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
        : tone === "rose"
          ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
          : tone === "emerald"
            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
            : "bg-zinc-100 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className={`rounded-full px-1.5 py-0.5 font-semibold ${cls}`}>
        {label}
      </span>
      <span className="font-semibold tabular-nums">{fmtNum(value)}</span>
    </div>
  )
}

function SourceBadge({
  state,
  sourceUpdatedAt,
  lastFetchedAt,
  error,
  refresh,
  hasRemoteConfig,
}: {
  state: "loading" | "ready" | "error" | "unconfigured"
  sourceUpdatedAt: Date | null
  lastFetchedAt: Date | null
  error: unknown
  refresh: () => void
  hasRemoteConfig: boolean
}) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 30_000)
    return () => clearInterval(id)
  }, [])

  const statusText = (() => {
    if (state === "loading")
      return hasRemoteConfig ? "Memuat data dari GitHub…" : "Memuat data…"
    if (state === "unconfigured")
      return "Mode lokal (GitHub belum dikonfigurasi)"
    if (state === "error") {
      const msg = error as { message?: string } | string | null
      const text =
        typeof msg === "string"
          ? msg
          : msg && typeof msg === "object" && "message" in msg
            ? msg.message
            : "Gagal memuat"
      return `Gagal: ${text ?? "—"}`
    }
    if (state === "ready") {
      if (sourceUpdatedAt) {
        return `Diperbarui ${formatRelative(sourceUpdatedAt)}`
      }
      if (lastFetchedAt) {
        return `Diperbarui ${formatRelative(lastFetchedAt)}`
      }
      return "Siap"
    }
    return ""
  })()

  const absolute = sourceUpdatedAt ?? lastFetchedAt

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {state === "loading" ? (
        <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
      ) : state === "error" ? (
        <AlertTriangle className="size-3.5 text-rose-500" />
      ) : state === "unconfigured" ? (
        <CloudOff className="size-3.5 text-muted-foreground" />
      ) : (
        <CheckCircle2 className="size-3.5 text-emerald-500" />
      )}
      <div className="leading-tight">
        <div
          className={
            state === "error"
              ? "font-medium text-rose-600 dark:text-rose-400"
              : "font-medium text-foreground"
          }
          title={absolute ? formatAbsolute(absolute) : undefined}
        >
          {statusText}
        </div>
        {absolute ? (
          <div className="text-muted-foreground tabular-nums">
            {formatAbsolute(absolute)}
          </div>
        ) : null}
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        onClick={refresh}
        disabled={state === "loading" || !hasRemoteConfig}
        aria-label="Muat ulang data"
        title={
          hasRemoteConfig
            ? "Muat ulang dari GitHub"
            : "Konfigurasi GitHub belum diisi"
        }
      >
        <RefreshCw
          className={state === "loading" ? "size-3.5 animate-spin" : "size-3.5"}
        />
      </Button>
    </div>
  )
}

function RegionTable({ regions }: { regions: RegionRow[] }) {
  if (regions.length === 0) {
    return (
      <div className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
        Tidak ada region assignment.
      </div>
    )
  }
  return (
    <div className="overflow-x-auto rounded-md border bg-background">
      <table className="w-full min-w-[720px] text-xs">
        <thead className="bg-muted/40 text-[10px] text-muted-foreground uppercase">
          <tr>
            <th className="px-3 py-1.5 text-left font-medium">Kecamatan</th>
            <th className="px-3 py-1.5 text-left font-medium">Desa</th>
            <th className="px-3 py-1.5 text-left font-medium">SLS</th>
            <th className="px-3 py-1.5 text-left font-medium">Sub-SLS</th>
            <th className="px-3 py-1.5 text-left font-medium">Kode SLS</th>
            <th className="px-3 py-1.5 text-right font-medium">Total</th>
            <th className="px-3 py-1.5 text-right font-medium">OPEN</th>
            <th className="px-3 py-1.5 text-right font-medium">SUB</th>
            <th className="px-3 py-1.5 text-right font-medium">REJ</th>
            <th className="px-3 py-1.5 text-right font-medium">APR</th>
            <th className="px-3 py-1.5 text-right font-medium">DRF</th>
            <th className="px-3 py-1.5 text-left font-medium">Progress</th>
          </tr>
        </thead>
        <tbody>
          {regions.map((r, i) => (
            <tr key={r.regionCode + i} className="border-t hover:bg-muted/20">
              <td className="px-3 py-1.5 text-muted-foreground">
                {r.region?.nmkec ?? "—"}
              </td>
              <td className="px-3 py-1.5 text-muted-foreground">
                {r.region?.nmdesa ?? "—"}
              </td>
              <td className="px-3 py-1.5 text-muted-foreground">
                {r.region?.nmsls ?? "—"}
              </td>
              <td className="px-3 py-1.5 text-muted-foreground">
                {r.region?.nmsubsls && r.region.nmsubsls !== r.region.nmsls
                  ? r.region.nmsubsls
                  : "—"}
              </td>
              <td className="px-3 py-1.5 text-muted-foreground tabular-nums">
                {r.regionCode}
              </td>
              <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                {fmtNum(r.total)}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {fmtNum(r.byStatus.open)}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {fmtNum(r.byStatus.submitted)}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {fmtNum(r.byStatus.rejected)}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {fmtNum(r.byStatus.approved)}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                {fmtNum(r.byStatus.draft)}
              </td>
              <td className="px-3 py-1.5">
                <Progress
                  value={
                    r.total > 0
                      ? (r.byStatus.approved +
                          r.byStatus.submitted +
                          r.byStatus.rejected +
                          r.byStatus.draft) /
                        r.total
                      : 0
                  }
                  showLabel
                  className="min-w-24"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SummaryCharts({
  summary,
}: {
  summary: {
    total: number
    open: number
    submitted: number
    rejected: number
    approved: number
    draft: number
  }
}) {
  const statusPie = useMemo(
    () => [
      {
        name: "OPEN",
        value: summary.open,
        color: "oklch(0.685 0.169 237.323)",
      },
      {
        name: "SUBMITTED",
        value: summary.submitted,
        color: "oklch(0.769 0.188 70.08)",
      },
      {
        name: "REJECTED",
        value: summary.rejected,
        color: "oklch(0.645 0.246 16.439)",
      },
      {
        name: "APPROVED",
        value: summary.approved,
        color: "oklch(0.696 0.17 162.48)",
      },
      { name: "DRAFT", value: summary.draft, color: "oklch(0.6 0.01 250)" },
    ],
    [summary]
  )

  const pieConfig: ChartConfig = {
    OPEN: { label: "OPEN", color: "oklch(0.685 0.169 237.323)" },
    SUBMITTED: { label: "SUBMITTED", color: "oklch(0.769 0.188 70.08)" },
    APPROVED: { label: "APPROVED", color: "oklch(0.696 0.17 162.48)" },
    REJECTED: { label: "REJECTED", color: "oklch(0.645 0.246 16.439)" },
    DRAFT: { label: "DRAFT", color: "oklch(0.6 0.01 250)" },
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-base">Komposisi Status</CardTitle>
          <CardDescription>
            Persentase tiap status (filter aktif)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summary.total === 0 ? (
            <div className="rounded-md border border-dashed px-3 py-10 text-center text-sm text-muted-foreground">
              Tidak ada data.
            </div>
          ) : (
            <ChartContainer config={pieConfig} className="mx-auto h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                  <Pie
                    data={statusPie}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={90}
                    strokeWidth={2}
                  >
                    {statusPie.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </ChartContainer>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

type NameLookup = {
  pplName: Map<string, string>
  pmlName: Map<string, { name: string; email: string }>
  pmlToPpl: Map<string, string>
}

function buildNames(progress: unknown): NameLookup {
  const out: NameLookup = {
    pplName: new Map(),
    pmlName: new Map(),
    pmlToPpl: new Map(),
  }
  const p = progress as {
    pengawas: Array<{
      userId: string
      name: string
      email: string
      pencacah: Array<{ userId: string; name: string; email: string }>
    }>
    unmatched: {
      pencacah: Array<{ userId: string; name?: string; email: string }>
    }
  }
  for (const pml of p.pengawas) {
    out.pmlName.set(pml.userId, { name: pml.name, email: pml.email })
    for (const ppl of pml.pencacah) {
      out.pplName.set(ppl.userId, ppl.name)
      out.pmlToPpl.set(ppl.userId, pml.userId)
    }
  }
  for (const u of p.unmatched.pencacah) {
    if (u.name && !out.pplName.has(u.userId)) out.pplName.set(u.userId, u.name)
  }
  return out
}

function buildRegionsFor(
  regions: {
    regionCode: string
    total: number
    statusBreakdown: { status: string; count: number }[]
  }[],
  regionMap: Map<string, RegionName>
): { regions: RegionRow[]; kecamatanSet: string[] } {
  const out: RegionRow[] = []
  const kecSet = new Set<string>()
  for (const r of regions) {
    const byStatus: Record<StatusKey, number> = {
      open: 0,
      submitted: 0,
      rejected: 0,
      approved: 0,
      draft: 0,
      revoked: 0,
    }
    for (const s of r.statusBreakdown) {
      byStatus[normalizeStatus(s.status)] += s.count
    }
    const region = regionMap.get(r.regionCode)
    if (region?.nmkec) kecSet.add(region.nmkec)
    out.push({
      regionCode: r.regionCode,
      region,
      total: r.total,
      byStatus,
    })
  }
  return {
    regions: out,
    kecamatanSet: Array.from(kecSet).sort(),
  }
}

function buildPplGroups(
  pencacahList: RawUser[],
  names: NameLookup,
  regionMap: Map<string, RegionName>
): PplRow[] {
  const out: PplRow[] = []
  for (const ppl of pencacahList) {
    const pmlId = names.pmlToPpl.get(ppl.userId)
    const pmlInfo = pmlId ? names.pmlName.get(pmlId) : undefined
    const realName = names.pplName.get(ppl.userId) ?? ppl.username
    const { regions, kecamatanSet } = buildRegionsFor(
      ppl.regionSummary,
      regionMap
    )
    const byStatus: Record<StatusKey, number> = {
      open: 0,
      submitted: 0,
      rejected: 0,
      approved: 0,
      draft: 0,
      revoked: 0,
    }
    let total = 0
    for (const r of regions) {
      total += r.total
      for (const k of Object.keys(byStatus) as StatusKey[]) {
        byStatus[k] += r.byStatus[k]
      }
    }
    out.push({
      id: `ppl:${ppl.userId}`,
      userId: ppl.userId,
      name: realName,
      email: ppl.email,
      pmlName: pmlInfo?.name ?? "—",
      pmlEmail: pmlInfo?.email ?? "",
      total,
      byStatus,
      regions,
      kecamatanSet,
    })
  }
  return out
}

function buildPmlGroups(
  pengawasList: RawUser[],
  names: NameLookup,
  regionMap: Map<string, RegionName>
): PmlRow[] {
  const out: PmlRow[] = []
  for (const pml of pengawasList) {
    if (pml.isPencacah) continue
    const realName = names.pmlName.get(pml.userId)?.name ?? pml.username
    const email = names.pmlName.get(pml.userId)?.email ?? pml.email
    const { regions, kecamatanSet } = buildRegionsFor(
      pml.regionSummary,
      regionMap
    )
    out.push({
      id: `pml:${pml.userId}`,
      userId: pml.userId,
      name: realName,
      email,
      total: pml.total,
      byStatus: aggregateStatuses(pml.regionSummary),
      regions,
      kecamatanSet,
    })
  }
  return out
}
