import { useCallback, useEffect, useMemo, useState } from "react"
import { cn } from "@/lib/utils"
import yesterdayProgress from "@/data/yesterday/progress.json"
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
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  CloudOff,
  Download,
  Loader2,
  Minus,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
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
const DAILY_TARGET = 9

const YESTERDAY_BASELINE_LABEL = (() => {
  const p = yesterdayProgress as ProgressSnapshot
  if (!p.last_updated) return undefined
  const d = new Date(p.last_updated)
  if (Number.isNaN(d.getTime())) return undefined
  return `baseline ${d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })}`
})()

type ProgressSortKey = "default" | "progress-desc" | "progress-asc"

function secondaryRatio(
  total: number,
  byStatus: Record<StatusKey, number>,
  isPml: boolean
): number {
  if (total <= 0) return 0
  if (isPml) return byStatus.approved / total
  return (byStatus.approved + byStatus.submitted + byStatus.revoked) / total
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

type DailyProgressSnapshot = {
  date: string
  total: number
  approved: number
  submitted: number
  rejected: number
  draft: number
  open: number
  overallProgress: number
  secondaryProgress: number
  dataDate: string | null
}

const DAILY_PROGRESS_KEY = "fasih.progress.history.v1"
const DAILY_PROGRESS_MAX_DAYS = 30

function todayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function readDailyProgress(): DailyProgressSnapshot[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(DAILY_PROGRESS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (p): p is DailyProgressSnapshot =>
          !!p &&
          typeof p === "object" &&
          typeof (p as DailyProgressSnapshot).date === "string"
      )
      .slice(-DAILY_PROGRESS_MAX_DAYS)
  } catch {
    return []
  }
}

function writeDailyProgress(items: DailyProgressSnapshot[]) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      DAILY_PROGRESS_KEY,
      JSON.stringify(items.slice(-DAILY_PROGRESS_MAX_DAYS))
    )
  } catch {
    // ignore quota / private mode
  }
}

function useDailyProgress() {
  const [history, setHistory] = useState<DailyProgressSnapshot[]>(() =>
    readDailyProgress()
  )

  const record = useCallback(
    (snapshot: Omit<DailyProgressSnapshot, "date">) => {
      const date = todayKey()
      setHistory((prev) => {
        const next = prev.slice()
        const idx = next.findIndex((p) => p.date === date)
        const entry: DailyProgressSnapshot = { date, ...snapshot }
        if (idx >= 0) next[idx] = entry
        else next.push(entry)
        const trimmed = next.slice(-DAILY_PROGRESS_MAX_DAYS)
        writeDailyProgress(trimmed)
        return trimmed
      })
    },
    []
  )

  return { history, record }
}

function aggregateGroups<
  T extends { total: number; byStatus: Record<StatusKey, number> },
>(groups: T[]): {
  total: number
  approved: number
  submitted: number
  rejected: number
  draft: number
  open: number
  revoked: number
} {
  const acc = {
    total: 0,
    approved: 0,
    submitted: 0,
    rejected: 0,
    draft: 0,
    open: 0,
    revoked: 0,
  }
  for (const g of groups) {
    acc.total += g.total
    acc.approved += g.byStatus.approved
    acc.submitted += g.byStatus.submitted
    acc.rejected += g.byStatus.rejected
    acc.draft += g.byStatus.draft
    acc.open += g.byStatus.open
    acc.revoked += g.byStatus.revoked
  }
  return acc
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

function buildProgressCsv(
  pplGroups: PplRow[],
  pmlGroups: PmlRow[]
): string {
  const lines: string[] = []
  lines.push(
    [
      "Role",
      "Name",
      "Email",
      "PML",
      "Kecamatan",
      "Total",
      "Progress_Pct",
    ].join(",")
  )

  const writeRows = (
    role: "PPL" | "PML",
    rows: Array<{
      name: string
      email: string
      pmlName?: string
      kecamatanSet: string[]
      total: number
      byStatus: Record<StatusKey, number>
    }>,
    isPml: boolean
  ) => {
    for (const g of rows) {
      const ratio = secondaryRatio(g.total, g.byStatus, isPml)
      const pct = (ratio * 100).toFixed(2)
      lines.push(
        [
          role,
          csvEscape(g.name),
          csvEscape(g.email),
          csvEscape(g.pmlName ?? ""),
          csvEscape(g.kecamatanSet.join("; ")),
          g.total.toString(),
          pct,
        ].join(",")
      )
    }
  }

  writeRows("PPL", pplGroups, false)
  writeRows("PML", pmlGroups, true)
  return lines.join("\r\n")
}

function downloadProgressCsv(
  pplGroups: PplRow[],
  pmlGroups: PmlRow[]
): { ok: boolean; count: number } {
  if (typeof window === "undefined") return { ok: false, count: 0 }
  const total = pplGroups.length + pmlGroups.length
  if (total === 0) return { ok: false, count: 0 }
  const csv = buildProgressCsv(pplGroups, pmlGroups)
  // BOM so Excel reads UTF-8 correctly
  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8",
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `progres-fasih-persentase-${todayKey()}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  return { ok: true, count: total }
}

function dayKeyOffset(offsetDays: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return todayKey(d)
}

type ProgressSnapshot = {
  last_updated?: string
  pengawas?: Array<{
    userId: string
    approved?: number
    submitted?: number
    pencacah?: Array<{
      userId: string
      approved?: number
      submitted?: number
    }>
  }>
  unmatched?: {
    pencacah?: Array<{ userId: string; approved?: number; submitted?: number }>
    pengawas?: Array<{ userId: string; approved?: number; submitted?: number }>
  }
}

type UserCounts = { approved: number; submitted: number }

function extractProgressCounts(
  progress: ProgressSnapshot | unknown
): Map<string, UserCounts> {
  const map = new Map<string, UserCounts>()
  const p = progress as ProgressSnapshot
  for (const pml of p.pengawas ?? []) {
    map.set(pml.userId, {
      approved: pml.approved ?? 0,
      submitted: pml.submitted ?? 0,
    })
    for (const ppl of pml.pencacah ?? []) {
      map.set(ppl.userId, {
        approved: ppl.approved ?? 0,
        submitted: ppl.submitted ?? 0,
      })
    }
  }
  for (const ppl of p.unmatched?.pencacah ?? []) {
    map.set(ppl.userId, {
      approved: ppl.approved ?? 0,
      submitted: ppl.submitted ?? 0,
    })
  }
  for (const pml of p.unmatched?.pengawas ?? []) {
    map.set(pml.userId, {
      approved: pml.approved ?? 0,
      submitted: pml.submitted ?? 0,
    })
  }
  return map
}

function computeIncrements(
  current: Map<string, UserCounts>,
  yesterday: Map<string, UserCounts>
): Map<string, number> {
  const map = new Map<string, number>()
  for (const [userId, curr] of current) {
    const yest = yesterday.get(userId)
    const yesterdayDone = yest ? yest.approved + yest.submitted : 0
    const todayDone = curr.approved + curr.submitted
    const inc = todayDone - yesterdayDone
    map.set(userId, inc > 0 ? inc : 0)
  }
  return map
}

type DailyLogStats = {
  today: number
  yesterday: number
  recent: number[]
  effectiveTargets: number[]
  average: number
  best: number
  trend: number
  hasData: boolean
  totalAssignments: number
  target: number
  effectiveTarget: number
  deficit: number
  yesterdayDeficit: number
}

const SPARK_DAYS = 10

function computeDailyStats(
  recent: number[],
  target: number,
  fallbackTotal: number
): DailyLogStats {
  // Pad/truncate to SPARK_DAYS so the math is consistent regardless of input length.
  const padded: number[] = []
  for (let i = 0; i < SPARK_DAYS; i++) {
    padded.push(recent[i] ?? 0)
  }
  const today_ = padded[padded.length - 1]
  const yesterday_ = padded[padded.length - 2] ?? 0
  const hasData = padded.some((v) => v > 0)
  let best = 0
  for (const v of padded) if (v > best) best = v
  const totalAssignments =
    padded.reduce((s, v) => s + v, 0) || fallbackTotal || target * SPARK_DAYS
  const average = totalAssignments / SPARK_DAYS

  // Yesterday's residual: today's target = base + max(0, base - yesterday_actual).
  // The residual is always measured against the base 9 (not the previous target),
  // so the daily target is capped at 2 * base (18 if they did 0 yesterday).
  // Each day in the window uses the *previous* day's actual to compute its target.
  const effectiveTargets: number[] = []
  for (let i = 0; i < padded.length; i++) {
    if (i === 0) {
      // No carry-in for the oldest day in the window.
      effectiveTargets.push(target)
    } else {
      const prevActual = padded[i - 1]
      const residual = Math.max(0, target - prevActual)
      effectiveTargets.push(target + residual)
    }
  }
  const yesterdayIndex = padded.length - 2
  const yesterdayDeficit =
    yesterdayIndex >= 0 ? Math.max(0, target - padded[yesterdayIndex]) : 0
  const effectiveTarget = effectiveTargets[effectiveTargets.length - 1]
  const deficit = Math.max(0, target - yesterday_)
  if (effectiveTarget > best) best = effectiveTarget

  return {
    today: today_,
    yesterday: yesterday_,
    recent: padded,
    effectiveTargets,
    average,
    best,
    trend: today_ - yesterday_,
    hasData,
    totalAssignments,
    target,
    effectiveTarget,
    deficit,
    yesterdayDeficit,
  }
}

function dailyStatus(
  today: number,
  target: number,
  hasData: boolean
): "met" | "on-track" | "behind" | "none" | "no-data" {
  if (!hasData) return "no-data"
  if (today >= target) return "met"
  if (today >= Math.max(1, Math.ceil(target * 0.5))) return "on-track"
  if (today > 0) return "behind"
  return "none"
}

function DailyTargetCell({
  stats,
  compact = false,
}: {
  stats: DailyLogStats
  compact?: boolean
}) {
  const target = stats.effectiveTarget
  const baseTarget = stats.target
  const status = dailyStatus(stats.today, target, stats.hasData)
  const tone =
    status === "met"
      ? "bg-emerald-100 text-emerald-700 ring-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800"
      : status === "on-track"
        ? "bg-amber-100 text-amber-700 ring-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800"
        : status === "behind"
          ? "bg-orange-100 text-orange-700 ring-orange-300 dark:bg-orange-950/50 dark:text-orange-300 dark:ring-orange-800"
          : status === "none"
            ? "bg-rose-100 text-rose-700 ring-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-800"
            : "bg-zinc-100 text-zinc-600 ring-zinc-300 dark:bg-zinc-900/50 dark:text-zinc-300 dark:ring-zinc-700"

  const TrendIcon =
    stats.trend > 0
      ? ArrowUp
      : stats.trend < 0
        ? ArrowDown
        : Minus
  const trendTone =
    stats.trend > 0
      ? "text-emerald-600 dark:text-emerald-400"
      : stats.trend < 0
        ? "text-rose-600 dark:text-rose-400"
        : "text-muted-foreground"

  const max = Math.max(stats.best, 1)
  const fmtIdDate = (iso: string) => {
    const d = new Date(iso + "T00:00:00")
    if (Number.isNaN(d.getTime())) return iso
    return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" })
  }
  const trendText = (() => {
    if (!stats.hasData) return "Belum ada data"
    if (stats.trend > 0) return `+${stats.trend} vs kemarin`
    if (stats.trend < 0) return `${stats.trend} vs kemarin`
    return "Sama dengan kemarin"
  })()
  const targetTitle = (() => {
    if (!stats.hasData) return "Belum ada data harian"
    if (stats.deficit > 0) {
      return `Target hari ini ${target} = ${baseTarget} dasar + ${stats.deficit} sisa defisit kemarin${YESTERDAY_BASELINE_LABEL ? ` (${YESTERDAY_BASELINE_LABEL})` : ""}`
    }
    return `Target hari ini ${target}${YESTERDAY_BASELINE_LABEL ? ` — ${YESTERDAY_BASELINE_LABEL}` : ""}`
  })()

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ring-1",
            tone
          )}
          title={targetTitle}
        >
          {stats.hasData ? (
            <>
              <span className="tabular-nums">{stats.today}</span>
              <span className="opacity-70">/ {target}</span>
              {status === "met" ? (
                <CheckCircle2 className="size-3" />
              ) : null}
            </>
          ) : (
            <span>— / {baseTarget}</span>
          )}
        </span>
        {stats.hasData && stats.deficit > 0 ? (
          <span
            className="inline-flex items-center gap-0.5 rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-medium text-orange-700 tabular-nums ring-1 ring-orange-300 dark:bg-orange-950/50 dark:text-orange-300 dark:ring-orange-800"
            title={`Sisa defisit yang harus dikejar hari ini (9 + defisit kemarin ${stats.yesterdayDeficit})`}
          >
            <TrendingUp className="size-2.5 rotate-180" />
            +{stats.deficit}
          </span>
        ) : null}
        {stats.hasData ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[10px] tabular-nums",
              trendTone
            )}
            title={`Kemarin: ${stats.yesterday}`}
          >
            <TrendIcon className="size-3" />
            {stats.trend === 0 ? "0" : Math.abs(stats.trend)}
          </span>
        ) : null}
        {!compact ? (
          <span className="text-muted-foreground text-[10px]">
            {trendText}
          </span>
        ) : null}
      </div>
      <div
        className="flex items-end gap-0.5"
        title={stats.recent
          .map(
            (v, i) =>
              `${fmtIdDate(dayKeyOffset(-(SPARK_DAYS - 1 - i)))}: ${v} / ${stats.effectiveTargets[i] ?? baseTarget}`
          )
          .join("\n")}
      >
        {stats.recent.map((v, i) => {
          const dayTarget = stats.effectiveTargets[i] ?? baseTarget
          const h = Math.max(2, Math.round((v / max) * 22))
          const isToday = i === stats.recent.length - 1
          const hitTarget = v >= dayTarget
          return (
            <span
              key={i}
              className={cn(
                "block w-1.5 rounded-sm",
                isToday
                  ? hitTarget
                    ? "bg-emerald-500"
                    : "bg-amber-500"
                  : hitTarget
                    ? "bg-emerald-300 dark:bg-emerald-700"
                    : "bg-zinc-300 dark:bg-zinc-700"
              )}
              style={{ height: `${h}px` }}
              title={`${fmtIdDate(dayKeyOffset(-(SPARK_DAYS - 1 - i)))}: ${v} / ${dayTarget}`}
            />
          )
        })}
      </div>
    </div>
  )
}

function DailyProgressStrip({
  today,
  yesterday,
  history,
}: {
  today: DailyProgressSnapshot | null
  yesterday: DailyProgressSnapshot | null
  history: DailyProgressSnapshot[]
}) {
  if (!today) return null

  const overallPct = today.overallProgress * 100
  const delta = yesterday ? today.overallProgress - yesterday.overallProgress : null
  const secondaryDelta = yesterday
    ? today.secondaryProgress - yesterday.secondaryProgress
    : null

  const trend =
    delta === null
      ? "neutral"
      : delta > 0.0005
        ? "up"
        : delta < -0.0005
          ? "down"
          : "flat"

  const trendCls =
    trend === "up"
      ? "border-emerald-300/60 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
      : trend === "down"
        ? "border-rose-300/60 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
        : trend === "flat"
          ? "border-zinc-300/60 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-300"
          : "border-sky-300/60 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300"

  const trendIcon =
    trend === "up" ? (
      <ArrowUp className="size-3" />
    ) : trend === "down" ? (
      <ArrowDown className="size-3" />
    ) : trend === "flat" ? (
      <Minus className="size-3" />
    ) : (
      <TrendingUp className="size-3" />
    )

  const fmtSigned = (n: number, digits = 1) => {
    const v = n * 100
    const sign = v > 0 ? "+" : v < 0 ? "" : "±"
    return `${sign}${v.toFixed(digits)}%`
  }

  const fmtIdDate = (iso: string) => {
    const d = new Date(iso + "T00:00:00")
    if (Number.isNaN(d.getTime())) return iso
    return d.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
    })
  }

  const recent = history.slice(-7)

  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm ${trendCls}`}
    >
      <div className="flex items-center gap-1.5 font-medium">
        <Activity className="size-3.5" />
        <span>Progress hari ini</span>
      </div>
      <div className="text-2xl font-semibold leading-none tabular-nums">
        {overallPct.toFixed(1)}%
      </div>
      <div
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${trendCls}`}
        title={
          yesterday
            ? `Dibanding ${fmtIdDate(yesterday.date)}`
            : "Belum ada data kemarin"
        }
      >
        {trendIcon}
        {delta === null ? (
          <span>Belum ada data kemarin</span>
        ) : (
          <span className="tabular-nums">
            {fmtSigned(delta)} dari kemarin
          </span>
        )}
      </div>
      {secondaryDelta !== null && Math.abs(secondaryDelta) > 0.0005 ? (
        <div className="inline-flex items-center gap-1 rounded-full border border-current/20 bg-background/40 px-2 py-0.5 text-[11px] tabular-nums">
          {secondaryDelta > 0 ? (
            <TrendingUp className="size-3" />
          ) : (
            <TrendingDown className="size-3" />
          )}
          Submitted+Approved {fmtSigned(secondaryDelta)}
        </div>
      ) : null}
      <div className="text-muted-foreground ml-auto flex items-center gap-2 text-[11px]">
        <span className="hidden sm:inline">7 hari terakhir:</span>
        <div className="flex items-end gap-0.5">
          {recent.length === 0 ? (
            <span className="text-muted-foreground/70">—</span>
          ) : (
            recent.map((p) => {
              const h = Math.max(4, Math.round(p.overallProgress * 22))
              const isToday = p.date === today.date
              return (
                <span
                  key={p.date}
                  className={`block w-1.5 rounded-sm ${
                    isToday
                      ? "bg-current"
                      : "bg-current/30"
                  }`}
                  style={{ height: `${h}px` }}
                  title={`${fmtIdDate(p.date)}: ${(p.overallProgress * 100).toFixed(1)}%`}
                />
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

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
  const [sort, setSort] = useState<ProgressSortKey>("default")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [downloadToast, setDownloadToast] = useState<string | null>(null)

  const { history: dailyHistory, record: recordDailyProgress } = useDailyProgress()

  // Persistent per-user counts from `src/data/yesterday/progress.json` (a snapshot
  // of the previous data publish). Combined with the live bundle below, this
  // gives us a real "work done since yesterday" figure used by the cumulative
  // deficit. Older days within the visible window are padded with 0s; newer
  // service can ship a richer history if needed.
  const yesterdayMap = useMemo(
    () => extractProgressCounts(yesterdayProgress),
    []
  )

  // Live per-user counts from the GitHub bundle.
  const currentMap = useMemo(
    () =>
      bundle
        ? extractProgressCounts(bundle.progress.data)
        : new Map<string, UserCounts>(),
    [bundle]
  )

  // Today's increment per user (live - yesterday), used as the "yesterday actual"
  // proxy in the cumulative deficit formula.
  const pplIncrements = useMemo(
    () => computeIncrements(currentMap, yesterdayMap),
    [currentMap, yesterdayMap]
  )

  // Pre-compute per-officer daily stats so the tables can render them.
  const pplDailyStats = useMemo(() => {
    const map = new Map<string, DailyLogStats>()
    if (pplGroups.length === 0) return map
    for (const g of pplGroups) {
      const todayInc = pplIncrements.get(g.userId) ?? 0
      // recent[SPARK_DAYS - 1] is today; older slots are 0 (we only have one
      // snapshot file, so we can't resolve earlier days).
      const recent: number[] = new Array(SPARK_DAYS - 1).fill(0)
      recent.push(todayInc)
      const stats = computeDailyStats(recent, DAILY_TARGET, g.total * 0.015)
      map.set(g.name, stats)
    }
    return map
  }, [pplGroups, pplIncrements])

  const pmlDailyStats = useMemo(() => {
    const map = new Map<string, DailyLogStats>()
    if (pmlGroups.length === 0) return map
    // PML's daily increment = sum of their PPLs' increments for today.
    const incByPml = new Map<string, number>()
    for (const ppl of pplGroups) {
      const inc = pplIncrements.get(ppl.userId) ?? 0
      incByPml.set(ppl.pmlName, (incByPml.get(ppl.pmlName) ?? 0) + inc)
    }
    for (const g of pmlGroups) {
      // A PML's daily work = sum of their PPLs' daily increments (the PML's own
      // approved/submitted counts live in the same file but we want the team
      // total, not the supervisor's own approvals).
      const todayInc = incByPml.get(g.name) ?? 0
      const recent: number[] = new Array(SPARK_DAYS - 1).fill(0)
      recent.push(todayInc)
      const pplCount = pplGroups.filter((p) => p.pmlName === g.name).length
      const target = Math.max(DAILY_TARGET, DAILY_TARGET * pplCount)
      const stats = computeDailyStats(recent, target, g.total * 0.015)
      map.set(g.name, stats)
    }
    return map
  }, [pmlGroups, pplGroups, pplIncrements])

  // Record today's progress snapshot whenever the data is ready.
  useEffect(() => {
    if (!bundle) return
    if (pplGroups.length === 0 && pmlGroups.length === 0) return
    const pplAgg = aggregateGroups(pplGroups)
    const pmlAgg = aggregateGroups(pmlGroups)
    const total = pplAgg.total + pmlAgg.total
    if (total <= 0) return
    const approved = pplAgg.approved + pmlAgg.approved
    const submitted = pplAgg.submitted + pmlAgg.submitted
    const rejected = pplAgg.rejected + pmlAgg.rejected
    const draft = pplAgg.draft + pmlAgg.draft
    const open = pplAgg.open + pmlAgg.open
    const revoked = pplAgg.revoked + pmlAgg.revoked
    const done = approved + submitted + rejected + draft + revoked
    recordDailyProgress({
      total,
      approved,
      submitted,
      rejected,
      draft,
      open,
      overallProgress: done / total,
      secondaryProgress: (approved + submitted + revoked) / total,
      dataDate: todayKey(bundle.latest),
    })
  }, [bundle, pplGroups, pmlGroups, recordDailyProgress])

  const dailyToday = useMemo(
    () => dailyHistory.find((p) => p.date === todayKey()) ?? null,
    [dailyHistory]
  )
  const dailyYesterday = useMemo(
    () => dailyHistory.find((p) => p.date === dayKeyOffset(-1)) ?? null,
    [dailyHistory]
  )

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleDownload = () => {
    const res = downloadProgressCsv(pplGroups, pmlGroups)
    if (res.ok) {
      setDownloadToast(
        `Berhasil mengunduh ${fmtNum(res.count)} baris (PPL + PML).`
      )
    } else {
      setDownloadToast("Tidak ada data untuk diunduh.")
    }
    window.setTimeout(() => setDownloadToast(null), 4000)
  }

  const canDownload = pplGroups.length + pmlGroups.length > 0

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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={!canDownload}
              aria-label="Unduh persentase progres per petugas"
              title={
                canDownload
                  ? "Unduh CSV berisi nama, email, dan persentase progres PPL & PML"
                  : "Belum ada data untuk diunduh"
              }
            >
              <Download className="size-3.5" />
              Unduh Persentase
            </Button>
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
        {downloadToast ? (
          <div className="text-muted-foreground rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
            {downloadToast}
          </div>
        ) : null}
      </div>

      <DailyProgressStrip
        today={dailyToday}
        yesterday={dailyYesterday}
        history={dailyHistory}
      />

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
            dailyStats={pplDailyStats}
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
            dailyStats={pmlDailyStats}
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
  dailyStats,
  pml,
  onPmlChange,
  ...fp
}: Omit<FilterProps, "pml" | "onPmlChange"> & {
  groups: PplRow[]
  pmlOptions: string[]
  dailyStats: Map<string, DailyLogStats>
  pml: string
  onPmlChange: (v: string) => void
}) {
  const kecOptions = useMemo(
    () => Array.from(new Set(groups.flatMap((g) => g.kecamatanSet))).sort(),
    [groups]
  )

  const filtered = useMemo(
    () => filterPpl(groups, { ...fp, pml, query: fp.query }),
    [groups, fp.status, fp.kec, pml, fp.sort, fp.query]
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
          dailyStats={dailyStats}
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

function PmlTab({
  groups,
  dailyStats,
  ...fp
}: FilterProps & {
  groups: PmlRow[]
  dailyStats: Map<string, DailyLogStats>
}) {
  const kecOptions = useMemo(
    () => Array.from(new Set(groups.flatMap((g) => g.kecamatanSet))).sort(),
    [groups]
  )

  const filtered = useMemo(
    () => filterPml(groups, fp),
    // fp is captured as the source of truth; we list the leaves we read
    [groups, fp.status, fp.kec, fp.sort, fp.query]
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
          dailyStats={dailyStats}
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
          value={fmtNum(summary.submitted + summary.approved + summary.revoked)}
          hint={`${fmtNum(summary.approved)} approved · ${fmtNum(summary.submitted)} submitted · ${fmtNum(summary.revoked)} revoked`}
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
    sort: ProgressSortKey
    query: string
  }
): PplRow[] {
  const q = fp.query.trim().toLowerCase()
  const rows = groups.filter((g) => {
    if (fp.kec !== "all" && !g.kecamatanSet.includes(fp.kec)) return false
    if (fp.pml !== "all" && g.pmlName !== fp.pml) return false
    if (fp.status !== "all" && !g.byStatus[fp.status]) return false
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
    sort: ProgressSortKey
    query: string
  }
): PmlRow[] {
  const q = fp.query.trim().toLowerCase()
  const rows = groups.filter((g) => {
    if (fp.kec !== "all" && !g.kecamatanSet.includes(fp.kec)) return false
    if (fp.status !== "all" && !g.byStatus[fp.status]) return false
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
  dailyStats,
  query,
  expanded,
  onToggle,
}: {
  rows: PplRow[]
  dailyStats: Map<string, DailyLogStats>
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
            dailyStats={dailyStats.get(g.name) ?? null}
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
        <table className="w-full min-w-[1080px] text-sm">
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
              <th className="px-3 py-2 text-left font-medium">
                Harian
                <span className="text-muted-foreground/70 ml-1 normal-case">
                  {DAILY_TARGET}/hari + defisit
                </span>
                {YESTERDAY_BASELINE_LABEL ? (
                  <span className="text-muted-foreground/60 ml-1 block text-[10px] normal-case">
                    {YESTERDAY_BASELINE_LABEL}
                  </span>
                ) : null}
              </th>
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
                dailyStats={dailyStats.get(g.name) ?? null}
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
  dailyStats,
  query,
  expanded,
  onToggle,
}: {
  rows: PmlRow[]
  dailyStats: Map<string, DailyLogStats>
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
            dailyStats={dailyStats.get(g.name) ?? null}
            matchCheck={(row, q) => row.name.toLowerCase().includes(q)}
          />
        ))}
      </div>

      {/* Desktop/tablet: scrollable table */}
      <div className="hidden overflow-x-auto rounded-md border sm:block">
        <table className="w-full min-w-[960px] text-sm">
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
              <th className="px-3 py-2 text-left font-medium">
                Harian
                {YESTERDAY_BASELINE_LABEL ? (
                  <span className="text-muted-foreground/60 ml-1 block text-[10px] normal-case">
                    {YESTERDAY_BASELINE_LABEL}
                  </span>
                ) : null}
              </th>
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
                dailyStats={dailyStats.get(g.name) ?? null}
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
  dailyStats,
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
  dailyStats: DailyLogStats | null
}) {
  const approvedRatio = total > 0 ? byStatus.approved / total : 0
  const submittedApprovedRatio =
    total > 0
      ? (byStatus.approved + byStatus.submitted + byStatus.revoked) / total
      : 0
  const secondaryRatio = isPml ? approvedRatio : submittedApprovedRatio
  const matched =
    !!query && matchCheck({ name, pmlName: metaName, kecamatanSet }, query)
  return (
    <>
      <tr
        className={
          matched
            ? "border-t bg-amber-100/70 hover:bg-amber-100 dark:bg-amber-900/40 dark:hover:bg-amber-900/60"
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
                      byStatus.revoked +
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
        <td className="px-3 py-2 align-top">
          {dailyStats ? (
            <DailyTargetCell stats={dailyStats} />
          ) : (
            <span className="text-muted-foreground text-[11px]">—</span>
          )}
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t bg-muted/30">
          <td colSpan={hideMetaCol ? 11 : 12} className="px-3 py-3">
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
  dailyStats,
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
  dailyStats: DailyLogStats | null
}) {
  const matched = !!query && matchCheck({ name, metaName, kecamatanSet }, query)
  const approvedRatio = total > 0 ? byStatus.approved / total : 0
  const submittedApprovedRatio =
    total > 0
      ? (byStatus.approved + byStatus.submitted + byStatus.revoked) / total
      : 0
  const secondaryRatio = isPml ? approvedRatio : submittedApprovedRatio
  return (
    <div
      className={
        matched
          ? "rounded-md border border-amber-300 bg-amber-100/70 dark:border-amber-700 dark:bg-amber-900/40"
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
                      byStatus.revoked +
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
                      byStatus.revoked +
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
        {dailyStats ? (
          <div className="mt-1 flex flex-col gap-1 rounded-md border bg-background/40 p-2">
            <div className="text-muted-foreground flex items-center justify-between text-[10px] font-medium tracking-wide uppercase">
              <span>Harian</span>
              <span className="tabular-nums">
                target {dailyStats.effectiveTarget}/hari
                {dailyStats.deficit > 0
                  ? ` (${dailyStats.target} + ${dailyStats.deficit} defisit)`
                  : ""}
              </span>
            </div>
            {YESTERDAY_BASELINE_LABEL ? (
              <div className="text-muted-foreground/60 text-[10px]">
                {YESTERDAY_BASELINE_LABEL}
              </div>
            ) : null}
            <DailyTargetCell stats={dailyStats} />
          </div>
        ) : null}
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
                          r.byStatus.revoked +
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
