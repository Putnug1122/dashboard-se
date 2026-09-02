import { useMemo } from "react"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { store, useStore } from "@/lib/store"
import { buildKecStats } from "@/lib/stats"
import { pct, fmtNum } from "@/lib/format"
import { DAILY_TARGET_PCT } from "@/types"
import { Home, MapPinned, BookOpen, ListChecks, AlertTriangle, Globe2, Sprout, Briefcase } from "lucide-react"
import { Separator } from "@/components/ui/separator"

type View =
  | "overview"
  | `kec:${string}`
  | "petunjuk"
  | "progres-fasih"
  | "anomali"
  | "anomali-provinsi"
  | "anomali-pertanian"
  | "anomali-ketenagakerjaan"

type Props = {
  current: View
  onNavigate: (v: View) => void
  variant?: "desktop" | "drawer"
}

export function Sidebar({ current, onNavigate, variant = "desktop" }: Props) {
  const logs = useStore((s) => s.logs)
  const { kecamatans } = useMemo(() => store.getSeed(), [])

  const kecStats = useMemo(
    () => kecamatans.map((k) => buildKecStats(k, logs)),
    [kecamatans, logs]
  )

  const grand = useMemo(() => {
    const target = kecStats.reduce((a, b) => a + b.target, 0)
    const realised = kecStats.reduce((a, b) => a + b.realised, 0)
    return { target, realised, pct: target > 0 ? realised / target : 0 }
  }, [kecStats])

  const wrapperClass =
    variant === "drawer"
      ? "flex w-full flex-col bg-sidebar text-sidebar-foreground"
      : "hidden w-72 shrink-0 border-r bg-sidebar text-sidebar-foreground md:flex md:flex-col"

  return (
    <aside className={wrapperClass}>
      <div className="flex items-center gap-2 px-4 py-4">
        <div className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <MapPinned className="size-5" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold">SE 2026 Lebong</div>
          <div className="text-[11px] text-muted-foreground">
            Dashboard Progress FASIH
          </div>
        </div>
      </div>
      <Separator />
      <div className="space-y-1 px-3 py-3">
        <NavItem
          active={current === "overview"}
          onClick={() => onNavigate("overview")}
          icon={<Home className="size-4" />}
          label="Ringkasan"
          sub="Seluruh kabupaten"
        />
        <NavItem
          active={current === "petunjuk"}
          onClick={() => onNavigate("petunjuk")}
          icon={<BookOpen className="size-4" />}
          label="Petunjuk"
          sub="Cara pakai"
        />
        <NavItem
          active={current === "progres-fasih"}
          onClick={() => onNavigate("progres-fasih")}
          icon={<ListChecks className="size-4" />}
          label="Progres FASIH"
          sub="Status per petugas"
        />
        <NavItem
          active={current === "anomali"}
          onClick={() => onNavigate("anomali")}
          icon={<AlertTriangle className="size-4" />}
          label="Anomali Data"
          sub="Keluarga & Usaha"
        />
        <NavItem
          active={current === "anomali-provinsi"}
          onClick={() => onNavigate("anomali-provinsi")}
          icon={<Globe2 className="size-4" />}
          label="Anomali Provinsi"
          sub="Folder fatal-error/"
          badge="fatal error"
        />
        <NavItem
          active={current === "anomali-pertanian"}
          onClick={() => onNavigate("anomali-pertanian")}
          icon={<Sprout className="size-4" />}
          label="Anomali Pertanian"
          sub="Sampel anomalipadi.csv"
        />
        <NavItem
          active={current === "anomali-ketenagakerjaan"}
          onClick={() => onNavigate("anomali-ketenagakerjaan")}
          icon={<Briefcase className="size-4" />}
          label="Anomali Ketenagakerjaan"
          sub="Jumlah pekerja dibayar"
        />
      </div>
      <div className="px-4 pb-1">
        <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Kecamatan · {kecStats.length}
        </div>
      </div>
      <ScrollArea className="flex-1 px-2 pb-3">
        <div className="flex flex-col gap-0.5">
          {kecStats.map((k) => {
            const active = current === `kec:${k.kec}`
            return (
              <button
                key={k.kec}
                onClick={() => onNavigate(`kec:${k.kec}`)}
                className={cn(
                  "group flex flex-col gap-1 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-sidebar-accent",
                  active && "bg-sidebar-accent ring-1 ring-sidebar-ring"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{k.kec}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                    {pct(k.pct)}
                  </span>
                </div>
                <div className="relative h-1 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full",
                      k.pct >= 1
                        ? "bg-emerald-500"
                        : k.pct >= 0.5
                          ? "bg-amber-500"
                          : k.pct > 0
                            ? "bg-sky-500"
                            : "bg-muted-foreground/30"
                    )}
                    style={{ width: `${Math.min(100, k.pct * 100)}%` }}
                  />
                </div>
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  {fmtNum(k.realised)} / {fmtNum(k.target)} · {k.pplCount} PPL
                </div>
              </button>
            )
          })}
        </div>
      </ScrollArea>
      <Separator />
      <div className="space-y-1 px-4 py-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Total Kabupaten</span>
          <span className="font-semibold tabular-nums">{pct(grand.pct)}</span>
        </div>
        <div className="text-muted-foreground tabular-nums">
          {fmtNum(grand.realised)} / {fmtNum(grand.target)} FASIH
        </div>
        <div className="pt-1 text-muted-foreground">
          Target harian: {(DAILY_TARGET_PCT * 100).toFixed(1)}% per PPL
        </div>
      </div>
    </aside>
  )
}

function NavItem({
  active,
  onClick,
  icon,
  label,
  sub,
  badge,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
  sub?: string
  badge?: string
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-sidebar-accent",
        active && "bg-sidebar-accent ring-1 ring-sidebar-ring"
      )}
    >
      <div className="text-muted-foreground">{icon}</div>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-2">
          <span className="font-medium">{label}</span>
          {badge ? (
            <span className="inline-flex h-4 shrink-0 items-center rounded-full bg-destructive/15 px-1.5 text-[9px] font-semibold tracking-wide text-destructive uppercase dark:bg-destructive/25">
              {badge}
            </span>
          ) : null}
        </div>
        {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
      </div>
    </button>
  )
}
