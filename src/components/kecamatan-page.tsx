import { useMemo, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/progress"
import { StatusBadge } from "@/components/status-badge"
import { KpiCard } from "@/components/kpi-card"
import { DatePickerCalendar } from "@/components/date-picker"
import { store, useStore } from "@/lib/store"
import { buildKecStats } from "@/lib/stats"
import { fmtNum, pct as fmtPct, fmtDateLong } from "@/lib/format"
import { CENSUS_END, CENSUS_START, DAILY_TARGET_PCT } from "@/types"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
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
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ListChecks,
  Save,
  User,
} from "lucide-react"

type View = "overview" | `kec:${string}` | "petunjuk"

export function KecamatanPage({
  kecName,
  onNavigate,
}: {
  kecName: string
  onNavigate: (v: View) => void
}) {
  const logs = useStore((s) => s.logs)
  const { kecamatans } = useMemo(() => store.getSeed(), [])
  const kec = kecamatans.find((k) => k.kec === kecName)
  const stats = kec ? buildKecStats(kec, logs) : null

  if (!kec || !stats) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => onNavigate("overview")}>
          <ArrowLeft className="mr-1.5 size-3.5" /> Kembali
        </Button>
        <p className="text-sm text-muted-foreground">
          Kecamatan tidak ditemukan.
        </p>
      </div>
    )
  }

  const chartData = stats.pmls.map((pm) => ({
    name: pm.name,
    Target: pm.target,
    Realisasi: pm.realised,
  }))

  const chartConfig: ChartConfig = {
    Target: { label: "Target", color: "oklch(0.715 0.143 215.221)" },
    Realisasi: { label: "Realisasi", color: "oklch(0.52 0.105 223.128)" },
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 w-fit"
          onClick={() => onNavigate("overview")}
        >
          <ArrowLeft className="mr-1.5 size-3.5" /> Ringkasan Kabupaten
        </Button>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Kecamatan {kec.kec}
            </h1>
            <p className="text-sm text-muted-foreground">
              {stats.pplCount} PPL dikelompokkan ke dalam {stats.pmlCount} PML
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          title="Target"
          value={fmtNum(stats.target)}
          hint="Total FASIH kecamatan"
          icon={<ListChecks className="size-4" />}
        />
        <KpiCard
          title="Realisasi"
          value={fmtNum(stats.realised)}
          hint={fmtPct(stats.pct) + " tercapai"}
          tone="primary"
        />
        <KpiCard
          title="Sisa"
          value={fmtNum(Math.max(0, stats.target - stats.realised))}
          hint="FASIH belum selesai"
          tone={stats.pct >= 1 ? "success" : "warning"}
        />
        <KpiCard
          title="Target harian / PPL"
          value={fmtNum(
            Math.round(
              (stats.target / Math.max(1, stats.pplCount)) * DAILY_TARGET_PCT
            )
          )}
          hint={`${(DAILY_TARGET_PCT * 100).toFixed(1)}% dari target`}
          icon={<Calendar className="size-4" />}
        />
      </div>

      <Tabs defaultValue="detail">
        <TabsList>
          <TabsTrigger value="detail">Detail PPL & PML</TabsTrigger>
          <TabsTrigger value="input">Input Harian</TabsTrigger>
          <TabsTrigger value="grafik">Grafik</TabsTrigger>
        </TabsList>
        <TabsContent value="detail" className="space-y-4">
          <DetailTable stats={stats} />
        </TabsContent>
        <TabsContent value="input">
          <DailyInputForm
            kec={kec.kec}
            ppls={stats.pmls.flatMap((p) =>
              p.ppls.map((pp) => ({
                id: pp.ppl.id,
                name: pp.ppl.name,
                target: pp.ppl.target,
                pml: pp.ppl.pml,
              }))
            )}
          />
        </TabsContent>
        <TabsContent value="grafik">
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-base">
                Target vs Realisasi per PML
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ChartContainer config={chartConfig} className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    layout="vertical"
                    margin={{ left: 80 }}
                  >
                    <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                    <XAxis type="number" tickLine={false} axisLine={false} />
                    <YAxis
                      dataKey="name"
                      type="category"
                      tickLine={false}
                      axisLine={false}
                      width={140}
                    />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar
                      dataKey="Target"
                      fill="var(--color-Target)"
                      radius={4}
                    />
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
        </TabsContent>
      </Tabs>
    </div>
  )
}

function DetailTable({ stats }: { stats: ReturnType<typeof buildKecStats> }) {
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-base">Daftar PML & PPL</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {stats.pmls.map((pm) => (
            <div key={pm.name} className="rounded-md border">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-md border-b bg-muted/40 px-3 py-2 text-sm">
                <div className="flex items-center gap-2">
                  <User className="size-3.5 text-muted-foreground" />
                  <span className="font-semibold">PML · {pm.name}</span>
                  <Badge
                    variant="secondary"
                    className="rounded-full text-[11px]"
                  >
                    {pm.ppls.length} PPL
                  </Badge>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="tabular-nums">
                    {fmtNum(pm.realised)} / {fmtNum(pm.target)}
                  </span>
                  <span className="w-20">
                    <Progress value={pm.pct} showLabel />
                  </span>
                  <StatusBadge pct={pm.pct} />
                </div>
              </div>
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-1.5 text-left font-medium">
                      Nama PPL
                    </th>
                    <th className="px-3 py-1.5 text-right font-medium">
                      Target
                    </th>
                    <th className="px-3 py-1.5 text-right font-medium">
                      Realisasi
                    </th>
                    <th className="px-3 py-1.5 text-left font-medium">
                      Progress
                    </th>
                    <th className="px-3 py-1.5 text-right font-medium">Sisa</th>
                    <th className="px-3 py-1.5 text-left font-medium">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pm.ppls.map((p) => (
                    <tr key={p.ppl.id} className="border-t hover:bg-muted/30">
                      <td className="px-3 py-2 font-medium">{p.ppl.name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtNum(p.ppl.target)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtNum(p.realised)}
                      </td>
                      <td className="px-3 py-2">
                        <Progress
                          value={p.pct}
                          showLabel
                          className="min-w-32"
                        />
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmtNum(Math.max(0, p.ppl.target - p.realised))}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge pct={p.pct} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

/** Daily input form: pick a date, then enter a value per PPL. */
function DailyInputForm({
  kec,
  ppls,
}: {
  kec: string
  ppls: { id: string; name: string; target: number; pml: string }[]
}) {
  const [date, setDate] = useState<string | null>(null)
  const [filter, setFilter] = useState<"all" | "remaining" | "done">("all")
  const [q, setQ] = useState("")

  return (
    <DailyInputFormBody
      key={date ?? "none"}
      kec={kec}
      ppls={ppls}
      date={date}
      onDateChange={setDate}
      filter={filter}
      onFilterChange={setFilter}
      q={q}
      onQChange={setQ}
    />
  )
}

function DailyInputFormBody({
  kec,
  ppls,
  date,
  onDateChange,
  filter,
  onFilterChange,
  q,
  onQChange,
}: {
  kec: string
  ppls: { id: string; name: string; target: number; pml: string }[]
  date: string | null
  onDateChange: (d: string) => void
  filter: "all" | "remaining" | "done"
  onFilterChange: (f: "all" | "remaining" | "done") => void
  q: string
  onQChange: (s: string) => void
}) {
  const logs = useStore((s) => s.logs)
  const [draft, setDraft] = useState<Record<string, string>>(() => {
    if (!date) return {}
    const init: Record<string, string> = {}
    for (const p of ppls) {
      const log = logs.find((l) => l.pplId === p.id && l.date === date)
      init[p.id] = log ? String(log.amount) : ""
    }
    return init
  })
  const [savedAt, setSavedAt] = useState<string | null>(null)

  const logMap = useMemo(() => {
    const m = new Map<string, number>()
    if (!date) return m
    for (const l of logs) {
      if (l.date !== date) continue
      m.set(l.pplId, (m.get(l.pplId) ?? 0) + l.amount)
    }
    return m
  }, [logs, date])

  const visible = useMemo(() => {
    let list = ppls
    if (q.trim()) {
      const k = q.toLowerCase()
      list = list.filter((p) => p.name.toLowerCase().includes(k))
    }
    if (filter === "remaining") {
      list = list.filter((p) => (logMap.get(p.id) ?? 0) < p.target)
    } else if (filter === "done") {
      list = list.filter((p) => (logMap.get(p.id) ?? 0) >= p.target)
    }
    return list
  }, [ppls, q, filter, logMap])

  const totalForDay = useMemo(
    () => Array.from(logMap.values()).reduce((a, b) => a + b, 0),
    [logMap]
  )

  const setVal = (id: string, v: string) => {
    if (v && !/^\d{0,6}$/.test(v)) return
    setDraft((d) => ({ ...d, [id]: v }))
  }

  const save = () => {
    if (!date) return
    const entries: Array<{ pplId: string; date: string; amount: number }> = []
    for (const p of ppls) {
      const v = Number(draft[p.id] ?? "")
      const existing = logMap.get(p.id) ?? 0
      const amount = Number.isFinite(v) && v > 0 ? v : 0
      if (amount !== existing) {
        entries.push({ pplId: p.id, date, amount })
      }
    }
    if (entries.length === 0) {
      setSavedAt(new Date().toLocaleTimeString("id-ID"))
      return
    }
    store.bulkSetLogs(entries)
    setSavedAt(new Date().toLocaleTimeString("id-ID"))
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-col gap-3">
          <div>
            <CardTitle className="text-base">Input Harian — {kec}</CardTitle>
            <p className="text-xs text-muted-foreground">
              Pilih tanggal sensus (15 Juni – 31 Agustus 2026), lalu masukkan
              jumlah FASIH yang selesai hari itu untuk setiap PPL.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">
                Tanggal <span className="text-destructive">*</span>
              </Label>
              <DatePickerCalendar
                value={date}
                onChange={onDateChange}
                min={CENSUS_START}
                max={CENSUS_END}
                align="start"
              >
                <Button
                  type="button"
                  variant={date ? "outline" : "default"}
                  className="h-10 w-full justify-between text-left font-normal sm:h-9"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Calendar className="size-4 shrink-0 text-muted-foreground" />
                    <span
                      className={
                        date
                          ? "truncate text-foreground"
                          : "truncate text-muted-foreground"
                      }
                    >
                      {date ? fmtDateLong(date) : "Pilih tanggal sensus…"}
                    </span>
                  </span>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                </Button>
              </DatePickerCalendar>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="q" className="text-xs">
                Cari PPL
              </Label>
              <Input
                id="q"
                value={q}
                onChange={(e) => onQChange(e.target.value)}
                placeholder="Nama PPL…"
                className="h-10 sm:h-9"
                disabled={!date}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Filter</Label>
              <Select
                value={filter}
                onValueChange={(v: typeof filter) => onFilterChange(v)}
                disabled={!date}
              >
                <SelectTrigger className="h-10 sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua PPL</SelectItem>
                  <SelectItem value="remaining">Belum selesai</SelectItem>
                  <SelectItem value="done">Sudah selesai</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pb-24 sm:pb-6">
        {!date ? (
          <div className="rounded-md border border-dashed bg-muted/40 px-4 py-10 text-center text-sm text-muted-foreground">
            <Calendar className="mx-auto mb-2 size-6" />
            <p className="font-medium text-foreground">Pilih tanggal dulu</p>
            <p className="mt-1 text-xs">
              Pilih tanggal sensus di atas untuk mulai mengisi realisasi harian.
              Hanya tanggal 15 Juni – 31 Agustus 2026 yang dapat dipilih.
            </p>
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
              <div className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Tanggal:</span>{" "}
                {fmtDateLong(date)}
                {" · "}
                <span className="font-medium text-foreground">
                  Total hari ini:
                </span>{" "}
                <span className="tabular-nums">
                  {fmtNum(totalForDay)} FASIH
                </span>
                {savedAt && (
                  <span className="ml-2 text-emerald-600 dark:text-emerald-400">
                    · Tersimpan {savedAt}
                  </span>
                )}
              </div>
              <div className="hidden gap-2 sm:flex">
                <Button
                  variant="default"
                  size="sm"
                  onClick={save}
                  disabled={!date}
                >
                  <Save className="mr-1.5 size-3.5" /> Simpan
                </Button>
              </div>
            </div>

            {/* Mobile: stacked cards (one per PPL) */}
            <div className="space-y-2 sm:hidden">
              {visible.length === 0 && (
                <div className="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                  Tidak ada PPL yang cocok.
                </div>
              )}
              {visible.map((p) => {
                const realised = logMap.get(p.id) ?? 0
                const pct = p.target > 0 ? realised / p.target : 0
                return (
                  <div key={p.id} className="rounded-md border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          PML {p.pml}
                        </div>
                      </div>
                      <div className="text-right text-[11px] tabular-nums">
                        <div className="text-muted-foreground">Sudah</div>
                        <div className="font-semibold">
                          {fmtNum(realised)} / {fmtNum(p.target)}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <Progress value={pct} className="flex-1" />
                      <span className="w-12 text-right text-[11px] text-muted-foreground tabular-nums">
                        {fmtPct(pct)}
                      </span>
                    </div>
                    <div className="mt-3">
                      <Label className="text-[11px] text-muted-foreground">
                        FASIH selesai hari ini
                      </Label>
                      <Input
                        type="text"
                        inputMode="numeric"
                        value={draft[p.id] ?? ""}
                        onChange={(e) => setVal(p.id, e.target.value)}
                        placeholder="0"
                        className="mt-1 h-11 text-base"
                      />
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Desktop/tablet: table */}
            <div className="hidden overflow-x-auto rounded-md border sm:block">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">PPL</th>
                    <th className="px-3 py-2 text-left font-medium">PML</th>
                    <th className="px-3 py-2 text-right font-medium">Target</th>
                    <th className="px-3 py-2 text-right font-medium">
                      Sudah Tercatat
                    </th>
                    <th className="px-3 py-2 text-left font-medium">
                      Input Hari Ini
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-3 py-6 text-center text-muted-foreground"
                      >
                        Tidak ada PPL yang cocok.
                      </td>
                    </tr>
                  )}
                  {visible.map((p) => {
                    const realised = logMap.get(p.id) ?? 0
                    return (
                      <tr key={p.id} className="border-t hover:bg-muted/30">
                        <td className="px-3 py-2 font-medium">{p.name}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {p.pml}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {fmtNum(p.target)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {fmtNum(realised)}
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            type="text"
                            inputMode="numeric"
                            value={draft[p.id] ?? ""}
                            onChange={(e) => setVal(p.id, e.target.value)}
                            placeholder="0"
                            className="h-9 w-28"
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Sticky save bar on mobile */}
            <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-popover/95 px-4 py-3 backdrop-blur sm:hidden">
              <div className="mx-auto flex max-w-6xl items-center gap-2">
                <div className="min-w-0 flex-1 text-xs">
                  <div className="truncate font-medium">
                    {fmtDateLong(date)}
                  </div>
                  <div className="truncate text-muted-foreground">
                    {fmtNum(totalForDay)} FASIH tercatat · {visible.length} PPL
                    terlihat
                  </div>
                </div>
                <Button
                  size="lg"
                  onClick={save}
                  disabled={!date}
                  className="h-11 px-5"
                >
                  <Save className="mr-1.5 size-4" /> Simpan
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
