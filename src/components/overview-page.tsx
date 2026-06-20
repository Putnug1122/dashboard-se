import { useMemo, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { StatusBadge } from "@/components/status-badge"
import { Progress } from "@/components/progress"
import { KpiCard } from "@/components/kpi-card"
import { store, useStore } from "@/lib/store"
import { buildKecStats } from "@/lib/stats"
import { fmtNum, pct as fmtPct } from "@/lib/format"
import { DAILY_TARGET_PCT } from "@/types"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
  ResponsiveContainer,
} from "recharts"
import { Calendar, CheckCircle2, Search, Target, Users } from "lucide-react"

type View = "overview" | `kec:${string}` | "petunjuk"

export function OverviewPage({
  onNavigate,
}: {
  onNavigate: (v: View) => void
}) {
  const logs = useStore((s) => s.logs)
  const [q, setQ] = useState("")
  const [sort, setSort] = useState<
    "name" | "pct-asc" | "pct-desc" | "target-desc"
  >("pct-desc")
  const [filter, setFilter] = useState<"all" | "done" | "progress" | "idle">(
    "all"
  )

  const { kecamatans } = useMemo(() => store.getSeed(), [])

  const stats = useMemo(
    () => kecamatans.map((k) => buildKecStats(k, logs)),
    [kecamatans, logs]
  )

  const grand = useMemo(() => {
    const target = stats.reduce((a, b) => a + b.target, 0)
    const realised = stats.reduce((a, b) => a + b.realised, 0)
    const pplCount = stats.reduce((a, b) => a + b.pplCount, 0)
    const pmlCount = stats.reduce((a, b) => a + b.pmlCount, 0)
    return {
      target,
      realised,
      pct: target ? realised / target : 0,
      pplCount,
      pmlCount,
    }
  }, [stats])

  const filtered = useMemo(() => {
    let list = stats
    if (q.trim()) {
      const k = q.toLowerCase()
      list = list.filter((x) => x.kec.toLowerCase().includes(k))
    }
    if (filter === "done") list = list.filter((x) => x.pct >= 1)
    else if (filter === "progress")
      list = list.filter((x) => x.pct > 0 && x.pct < 1)
    else if (filter === "idle") list = list.filter((x) => x.pct === 0)
    list = [...list]
    if (sort === "name") list.sort((a, b) => a.kec.localeCompare(b.kec))
    else if (sort === "pct-asc") list.sort((a, b) => a.pct - b.pct)
    else if (sort === "pct-desc") list.sort((a, b) => b.pct - a.pct)
    else if (sort === "target-desc") list.sort((a, b) => b.target - a.target)
    return list
  }, [stats, q, sort, filter])

  const chartData = useMemo(
    () =>
      stats.map((s) => ({
        kec: s.kec,
        Target: s.target,
        Realisasi: s.realised,
      })),
    [stats]
  )

  const chartConfig: ChartConfig = {
    Target: { label: "Target", color: "oklch(0.715 0.143 215.221)" },
    Realisasi: { label: "Realisasi", color: "oklch(0.52 0.105 223.128)" },
  }

  const todayKey = useMemo(() => new Date().toISOString().slice(0, 10), [])
  const todayTotal = useMemo(
    () =>
      logs.filter((l) => l.date === todayKey).reduce((a, b) => a + b.amount, 0),
    [logs, todayKey]
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            Ringkasan Kabupaten
          </h1>
          <p className="text-sm text-muted-foreground">
            Periode sensus 15 Juni 2026 – 31 Agustus 2026 ·{" "}
            {fmtNum(grand.pplCount)} PPL · {fmtNum(grand.pmlCount)} PML
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          title="Total Target"
          value={fmtNum(grand.target)}
          hint="FASIH, seluruh kabupaten"
          icon={<Target className="size-4" />}
        />
        <KpiCard
          title="Total Realisasi"
          value={fmtNum(grand.realised)}
          hint={`${fmtPct(grand.pct)} tercapai`}
          tone="primary"
          icon={<CheckCircle2 className="size-4" />}
        />
        <KpiCard
          title="Input Hari Ini"
          value={fmtNum(todayTotal)}
          hint={new Date().toLocaleDateString("id-ID", {
            weekday: "long",
            day: "2-digit",
            month: "long",
          })}
          tone={todayTotal > 0 ? "success" : "default"}
          icon={<Calendar className="size-4" />}
        />
        <KpiCard
          title="Petugas"
          value={`${fmtNum(grand.pplCount)} / ${fmtNum(grand.pmlCount)}`}
          hint="PPL aktif / PML"
          icon={<Users className="size-4" />}
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">Progress per Kecamatan</CardTitle>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative w-full sm:w-44">
                <Search className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Cari kecamatan…"
                  className="h-9 w-full pl-7 sm:h-8 sm:w-44"
                />
              </div>
              <Select
                value={filter}
                onValueChange={(v: typeof filter) => setFilter(v)}
              >
                <SelectTrigger className="h-9 w-full sm:h-8 sm:w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua status</SelectItem>
                  <SelectItem value="done">Selesai</SelectItem>
                  <SelectItem value="progress">Berjalan</SelectItem>
                  <SelectItem value="idle">Belum mulai</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={sort}
                onValueChange={(v: typeof sort) => setSort(v)}
              >
                <SelectTrigger className="h-9 w-full sm:h-8 sm:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pct-desc">% Tertinggi dulu</SelectItem>
                  <SelectItem value="pct-asc">% Terendah dulu</SelectItem>
                  <SelectItem value="target-desc">Target Terbesar</SelectItem>
                  <SelectItem value="name">Nama A–Z</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Mobile: stacked cards */}
          <div className="space-y-2 sm:hidden">
            {filtered.length === 0 && (
              <div className="rounded-md border border-dashed px-3 py-8 text-center text-sm text-muted-foreground">
                Tidak ada kecamatan yang cocok dengan filter.
              </div>
            )}
            {filtered.map((k) => (
              <button
                key={k.kec}
                type="button"
                onClick={() => onNavigate(`kec:${k.kec}`)}
                className="block w-full rounded-md border p-3 text-left transition-colors hover:bg-muted/40 active:bg-muted/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {k.kec}
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {k.pplCount} PPL · {k.pmlCount} PML
                    </div>
                  </div>
                  <StatusBadge pct={k.pct} />
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Progress value={k.pct} className="flex-1" />
                  <span className="w-14 text-right text-xs font-medium tabular-nums">
                    {fmtPct(k.pct)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    {fmtNum(k.realised)} / {fmtNum(k.target)} FASIH
                  </span>
                  <span className="font-medium text-primary">Buka →</span>
                </div>
              </button>
            ))}
            <div className="mt-2 flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-sm font-semibold">
              <span>Total Kabupaten</span>
              <span className="tabular-nums">{fmtPct(grand.pct)}</span>
            </div>
          </div>

          {/* Desktop/tablet: table */}
          <div className="hidden overflow-x-auto rounded-md border sm:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Kecamatan</th>
                  <th className="px-3 py-2 text-right font-medium">Target</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Realisasi
                  </th>
                  <th className="px-3 py-2 text-left font-medium">Progress</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-left font-medium">PPL / PML</th>
                  <th className="px-3 py-2 text-right font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center text-sm text-muted-foreground"
                    >
                      Tidak ada kecamatan yang cocok dengan filter.
                    </td>
                  </tr>
                )}
                {filtered.map((k) => (
                  <tr key={k.kec} className="border-t hover:bg-muted/40">
                    <td className="px-3 py-2.5 font-medium">{k.kec}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {fmtNum(k.target)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {fmtNum(k.realised)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Progress value={k.pct} showLabel className="min-w-32" />
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge pct={k.pct} />
                    </td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                      {k.pplCount} / {k.pmlCount}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onNavigate(`kec:${k.kec}`)}
                      >
                        Buka →
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/40 text-sm font-semibold">
                  <td className="px-3 py-2.5">Total Kabupaten</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {fmtNum(grand.target)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {fmtNum(grand.realised)}
                  </td>
                  <td className="px-3 py-2.5">
                    <Progress
                      value={grand.pct}
                      showLabel
                      className="min-w-32"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge pct={grand.pct} />
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                    {fmtNum(grand.pplCount)} / {fmtNum(grand.pmlCount)}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Target vs Realisasi</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={chartConfig} className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 24 }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="kec"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    angle={-30}
                    textAnchor="end"
                    interval={0}
                    height={50}
                  />
                  <YAxis tickLine={false} axisLine={false} />
                  <ChartTooltip
                    content={<ChartTooltipContent indicator="dashed" />}
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Bar dataKey="Target" fill="var(--color-Target)" radius={4} />
                  <Bar
                    dataKey="Realisasi"
                    fill="var(--color-Realisasi)"
                    radius={4}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Ringkasan Cepat</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <SummaryRow
              label="Selesai (100%)"
              value={stats.filter((s) => s.pct >= 1).length}
              of={stats.length}
              tone="success"
            />
            <SummaryRow
              label="Hampir selesai (≥75%)"
              value={stats.filter((s) => s.pct >= 0.75 && s.pct < 1).length}
              of={stats.length}
              tone="primary"
            />
            <SummaryRow
              label="Berjalan (1–74%)"
              value={stats.filter((s) => s.pct > 0 && s.pct < 0.75).length}
              of={stats.length}
              tone="warning"
            />
            <SummaryRow
              label="Belum mulai (0%)"
              value={stats.filter((s) => s.pct === 0).length}
              of={stats.length}
              tone="danger"
            />
            <div className="mt-2 rounded-md bg-muted/50 p-3 text-xs">
              <div className="mb-1 font-medium text-foreground">
                Target harian per PPL
              </div>
              <div className="text-muted-foreground tabular-nums">
                {(DAILY_TARGET_PCT * 100).toFixed(1)}% dari total target PPL per
                hari (konstan).
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function SummaryRow({
  label,
  value,
  of,
  tone,
}: {
  label: string
  value: number
  of: number
  tone: "success" | "primary" | "warning" | "danger"
}) {
  const dot: Record<typeof tone, string> = {
    success: "bg-emerald-500",
    primary: "bg-sky-500",
    warning: "bg-amber-500",
    danger: "bg-rose-500",
  }
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className={`size-2 rounded-full ${dot[tone]}`} />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <div className="text-sm font-semibold tabular-nums">
        {value}{" "}
        <span className="font-normal text-muted-foreground">/ {of}</span>
      </div>
    </div>
  )
}
