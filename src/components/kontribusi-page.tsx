import { useMemo, useState } from "react"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { fmtNum } from "@/lib/format"
import {
  CONTRIB_SUBMITTED_ALIAS,
  computeContribMeta,
  listKecamatanOptions,
} from "@/lib/kontribusi-data"
import { Activity, Clock, MapPin, Sparkles, X } from "lucide-react"

const MONTH_LABELS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
]
const DAY_SHORT_LABELS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"]

function bucketLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0
  if (count === 1) return 1
  if (count <= 3) return 2
  if (count <= 6) return 3
  return 4
}

const BUCKET_BG: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-zinc-100 dark:bg-zinc-900",
  1: "bg-emerald-200 dark:bg-emerald-900",
  2: "bg-emerald-400 dark:bg-emerald-700",
  3: "bg-emerald-600 dark:bg-emerald-500",
  4: "bg-emerald-800 dark:bg-emerald-300",
}

const BUCKET_LABEL: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "0 submission",
  1: "1 submission",
  2: "2–3",
  3: "4–6",
  4: "7+",
}

type DayColumn = {
  date: string
  inRange: boolean
  hourly: number[]
}

function buildColumns(
  startISO: string,
  endISO: string,
  counts: Record<string, { hourly: number[] }>
): DayColumn[] {
  const cols: DayColumn[] = []
  const start = new Date(startISO + "T00:00:00")
  const end = new Date(endISO + "T00:00:00")
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return cols
  const cur = new Date(start)
  while (cur <= end) {
    const y = cur.getFullYear()
    const m = String(cur.getMonth() + 1).padStart(2, "0")
    const d = String(cur.getDate()).padStart(2, "0")
    const iso = `${y}-${m}-${d}`
    cols.push({
      date: iso,
      inRange: true,
      hourly: counts[iso]?.hourly ?? new Array(24).fill(0),
    })
    cur.setDate(cur.getDate() + 1)
  }
  return cols
}

function monthLabelColumns(
  cols: DayColumn[]
): Array<{ col: number; label: string }> {
  const out: Array<{ col: number; label: string }> = []
  let lastMonth = -1
  for (let i = 0; i < cols.length; i += 1) {
    const d = new Date(cols[i].date + "T00:00:00")
    if (Number.isNaN(d.getTime())) continue
    const m = d.getMonth()
    if (m !== lastMonth) {
      out.push({ col: i, label: MONTH_LABELS_ID[m] })
      lastMonth = m
    }
  }
  return out
}

export function KontribusiPage() {
  const [kecamatan, setKecamatan] = useState<string | null>(null)

  // The full list of kecamatan names comes from the data; compute once
  // because listKecamatanOptions is O(rows) but stable across filter
  // changes.
  const kecamatanOptions = useMemo(() => listKecamatanOptions(), [])

  // Re-aggregate when the kecamatan filter changes.
  const meta = useMemo(
    () => computeContribMeta({ kecamatan }),
    [kecamatan]
  )
  const cols = useMemo(
    () => buildColumns(meta.startDate, meta.endDate, meta.counts),
    [meta]
  )
  const monthLabels = useMemo(() => monthLabelColumns(cols), [cols])

  const totalActiveDays = useMemo(
    () => Object.values(meta.counts).filter((c) => c.count > 0).length,
    [meta]
  )
  const peakDay = useMemo(() => {
    let best: { date: string; count: number } | null = null
    for (const c of Object.values(meta.counts)) {
      if (!best || c.count > best.count) best = { date: c.date, count: c.count }
    }
    return best
  }, [meta])
  const peakHour = useMemo(() => {
    let best: { hour: number; count: number } | null = null
    for (let h = 0; h < 24; h += 1) {
      const v = meta.hourlyTotals[h] ?? 0
      if (!best || v > best.count) best = { hour: h, count: v }
    }
    return best
  }, [meta])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Kontribusi FASIH
        </h1>
        <p className="text-sm text-muted-foreground">
          Grafik kontribusi per jam untuk status{" "}
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            {CONTRIB_SUBMITTED_ALIAS}
          </span>{" "}
          dari{" "}
          <span className="font-medium text-foreground">
            15 Juni – 31 Agustus 2026
          </span>
          {kecamatan ? (
            <>
              {" "}
              · Filter kecamatan:{" "}
              <span className="font-semibold text-foreground">
                {kecamatan}
              </span>
            </>
          ) : null}
          .
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div>
              <CardTitle className="text-base">Filter</CardTitle>
              <CardDescription>
                Pilih kecamatan untuk membatasi grafik ke satu wilayah
                saja. Setiap nama diambil dari field{" "}
                <span className="font-mono text-[11px]">
                  region.level3.name
                </span>{" "}
                pada baris di <span className="font-mono text-[11px]">datatable</span>.
              </CardDescription>
            </div>
            <div className="flex items-end gap-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="kontribusi-kecamatan"
                  className="text-xs font-medium"
                >
                  Kecamatan
                </label>
                <Select
                  value={kecamatan ?? "__all__"}
                  onValueChange={(v) =>
                    setKecamatan(v === "__all__" ? null : v)
                  }
                >
                  <SelectTrigger
                    id="kontribusi-kecamatan"
                    className="h-9 w-56"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">
                      Semua kecamatan
                    </SelectItem>
                    {kecamatanOptions.map((k) => (
                      <SelectItem key={k} value={k}>
                        {k}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {kecamatan ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setKecamatan(null)}
                  className="h-9"
                >
                  <X className="mr-1 size-3.5" /> Reset
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryTile
          icon={<Activity className="size-4" />}
          label="Total SUBMITTED"
          value={fmtNum(meta.totalSubmitted)}
          hint={
            kecamatan
              ? `Kec. ${kecamatan}`
              : `${fmtNum(meta.totalRows)} baris`
          }
          tone="success"
        />
        <SummaryTile
          icon={<Sparkles className="size-4" />}
          label="Hari Aktif"
          value={fmtNum(totalActiveDays)}
          hint={`dari ${fmtNum(Object.keys(meta.counts).length)} hari`}
          tone="primary"
        />
        <SummaryTile
          icon={<Clock className="size-4" />}
          label="Jam Tersibuk"
          value={
            peakHour
              ? `${String(peakHour.hour).padStart(2, "0")}:00`
              : "—"
          }
          hint={
            peakHour
              ? `${fmtNum(peakHour.count)} submission`
              : "Belum ada submission"
          }
          tone="warning"
        />
        <SummaryTile
          icon={<MapPin className="size-4" />}
          label="Kecamatan Pilihan"
          value={kecamatan ?? "Semua"}
          hint={
            kecamatan
              ? "Filter aktif"
              : `${fmtNum(kecamatanOptions.length)} kecamatan`
          }
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Grafik Kontribusi 24 Jam
          </CardTitle>
          <CardDescription>
            Tiap kolom adalah satu hari (15 Jun – 31 Agu 2026), dan tiap sel
            adalah satu jam (00:00 – 23:00). Warna lebih gelap = lebih banyak
            submission berstatus{" "}
            <span className="font-mono text-[11px]">
              {CONTRIB_SUBMITTED_ALIAS}
            </span>
            {kecamatan
              ? ` di Kecamatan ${kecamatan}`
              : ""}
            . Arahkan kursor ke sel untuk melihat jumlah persisnya.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ContribGraph
            cols={cols}
            monthLabels={monthLabels}
            startDate={meta.startDate}
            endDate={meta.endDate}
            totalSubmitted={meta.totalSubmitted}
            peakDay={peakDay}
            peakHour={peakHour}
            filterKecamatan={kecamatan}
          />
        </CardContent>
      </Card>
    </div>
  )
}

const CELL = "size-4 rounded-sm"
const GAP = "gap-[2px]"

function ContribGraph({
  cols,
  monthLabels,
  startDate,
  endDate,
  totalSubmitted,
  peakDay,
  peakHour,
  filterKecamatan,
}: {
  cols: DayColumn[]
  monthLabels: Array<{ col: number; label: string }>
  startDate: string
  endDate: string
  totalSubmitted: number
  peakDay: { date: string; count: number } | null
  peakHour: { hour: number; count: number } | null
  filterKecamatan: string | null
}) {
  if (cols.length === 0) {
    return (
      <div className="text-muted-foreground rounded-md border border-dashed px-3 py-10 text-center text-sm">
        Rentang tanggal kosong.
      </div>
    )
  }

  // Each column is one day, each cell within a column is one hour (0..23).
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto pb-2">
        <div className="inline-block min-w-full">
          {/* Month labels row */}
          <div className="ml-12 mb-1 flex text-[10px] tracking-wide text-muted-foreground uppercase">
            {cols.map((col, i) => {
              const ml = monthLabels.find((m) => m.col === i)
              return (
                <div
                  key={col.date}
                  className="flex w-4 shrink-0 items-center pl-0.5"
                >
                  {ml?.label ?? ""}
                </div>
              )
            })}
          </div>

          <div className="flex">
            {/* Hour labels column */}
            <div className="mr-1 flex w-11 shrink-0 flex-col text-[10px] text-muted-foreground">
              {Array.from({ length: 24 }, (_, h) => (
                <div
                  key={h}
                  className={`flex h-4 items-center justify-end pr-1 tabular-nums ${
                    h % 3 === 0 ? "" : "invisible"
                  }`}
                >
                  {String(h).padStart(2, "0")}
                </div>
              ))}
            </div>

            {/* Hour grid */}
            <div className={`flex ${GAP}`}>
              {cols.map((col) => (
                <div
                  key={col.date}
                  className={`flex w-4 shrink-0 flex-col ${GAP}`}
                >
                  {col.hourly.map((c, h) => {
                    const level = bucketLevel(c)
                    const dateObj = new Date(col.date + "T00:00:00")
                    const dow = DAY_SHORT_LABELS[dateObj.getDay()] ?? ""
                    const title = `${dow} ${col.date} ${String(h).padStart(2, "0")}:00 — ${c} submission${c === 1 ? "" : "s"}`
                    return (
                      <div
                        key={h}
                        title={title}
                        className={`${CELL} ${BUCKET_BG[level]} transition-transform hover:scale-125`}
                      />
                    )
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Day-of-week + day-of-month labels along the bottom */}
          <div className="ml-12 mt-1 flex">
            {cols.map((col) => {
              const dateObj = new Date(col.date + "T00:00:00")
              const dow = dateObj.getDay()
              const day = dateObj.getDate()
              return (
                <div
                  key={col.date}
                  className="flex w-4 shrink-0 flex-col items-center text-[9px] text-muted-foreground"
                >
                  <span className={dow === 0 ? "" : "invisible"}>M</span>
                  <span
                    className={
                      day === 1
                        ? "font-semibold text-foreground"
                        : "invisible"
                    }
                  >
                    {day}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span>
          {fmtNum(totalSubmitted)} submission
          {filterKecamatan ? <> di <span className="font-semibold text-foreground">{filterKecamatan}</span></> : null}{" "}
          pada {startDate} → {endDate}
          {peakDay ? (
            <>
              {" "}
              · Puncak harian:{" "}
              <span className="font-semibold">{peakDay.count}</span> pada{" "}
              {peakDay.date}
            </>
          ) : null}
          {peakHour && peakHour.count > 0 ? (
            <>
              {" "}
              · Puncak per jam:{" "}
              <span className="font-semibold">{peakHour.count}</span> pada{" "}
              {String(peakHour.hour).padStart(2, "0")}:00
            </>
          ) : null}
        </span>
        <div className="flex items-center gap-1.5">
          <span>Sedikit</span>
          {([0, 1, 2, 3, 4] as const).map((b) => (
            <span
              key={b}
              title={BUCKET_LABEL[b]}
              className={`${CELL} ${BUCKET_BG[b]}`}
            />
          ))}
          <span>Banyak</span>
        </div>
      </div>
    </div>
  )
}

function SummaryTile({
  icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint?: string
  tone?: "default" | "primary" | "success" | "warning" | "danger"
}) {
  const toneClass =
    tone === "success"
      ? "border-emerald-200/60 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20"
      : tone === "primary"
        ? "border-sky-200/60 bg-sky-50/40 dark:border-sky-900/40 dark:bg-sky-950/20"
        : tone === "warning"
          ? "border-amber-200/60 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/20"
          : tone === "danger"
            ? "border-rose-200/60 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/20"
            : "border-border bg-card"
  return (
    <div className={`rounded-lg border p-3 ${toneClass}`}>
      <div className="text-muted-foreground flex items-center gap-1.5 text-[11px] font-medium tracking-wide uppercase">
        {icon}
        {label}
      </div>
      <div className="mt-1.5 truncate text-lg font-semibold tabular-nums">
        {value}
      </div>
      {hint ? (
        <div className="text-muted-foreground truncate text-[11px]">{hint}</div>
      ) : null}
    </div>
  )
}
