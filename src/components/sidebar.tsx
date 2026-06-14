import { useMemo } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { store, useStore } from '@/lib/store'
import { buildKecStats } from '@/lib/stats'
import { pct, fmtNum } from '@/lib/format'
import { Home, MapPinned, BookOpen } from 'lucide-react'
import { Separator } from '@/components/ui/separator'

type View = 'overview' | `kec:${string}` | 'petunjuk'

type Props = {
  current: View
  onNavigate: (v: View) => void
}

export function Sidebar({ current, onNavigate }: Props) {
  const logs = useStore((s) => s.logs)
  const settings = useStore((s) => s.settings)
  const { kecamatans } = useMemo(() => store.getSeed(), [])

  const kecStats = useMemo(
    () =>
      kecamatans.map((k) => buildKecStats(k, logs)),
    [kecamatans, logs],
  )

  const grand = useMemo(() => {
    const target = kecStats.reduce((a, b) => a + b.target, 0)
    const realised = kecStats.reduce((a, b) => a + b.realised, 0)
    return { target, realised, pct: target > 0 ? realised / target : 0 }
  }, [kecStats])

  return (
    <aside className="bg-sidebar text-sidebar-foreground hidden w-72 shrink-0 border-r md:flex md:flex-col">
      <div className="flex items-center gap-2 px-4 py-4">
        <div className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-md">
          <MapPinned className="size-5" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold">SE 2026 Lebong</div>
          <div className="text-muted-foreground text-[11px]">Dashboard Progress FASIH</div>
        </div>
      </div>
      <Separator />
      <div className="space-y-1 px-3 py-3">
        <NavItem
          active={current === 'overview'}
          onClick={() => onNavigate('overview')}
          icon={<Home className="size-4" />}
          label="Ringkasan"
          sub="Seluruh kabupaten"
        />
        <NavItem
          active={current === 'petunjuk'}
          onClick={() => onNavigate('petunjuk')}
          icon={<BookOpen className="size-4" />}
          label="Petunjuk"
          sub="Cara pakai"
        />
      </div>
      <div className="px-4 pb-1">
        <div className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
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
                  'group hover:bg-sidebar-accent flex flex-col gap-1 rounded-md px-3 py-2 text-left text-sm transition-colors',
                  active && 'bg-sidebar-accent ring-1 ring-sidebar-ring',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{k.kec}</span>
                  <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
                    {pct(k.pct)}
                  </span>
                </div>
                <div className="bg-muted relative h-1 w-full overflow-hidden rounded-full">
                  <div
                    className={cn(
                      'h-full',
                      k.pct >= 1
                        ? 'bg-emerald-500'
                        : k.pct >= 0.5
                          ? 'bg-amber-500'
                          : k.pct > 0
                            ? 'bg-sky-500'
                            : 'bg-muted-foreground/30',
                    )}
                    style={{ width: `${Math.min(100, k.pct * 100)}%` }}
                  />
                </div>
                <div className="text-muted-foreground text-[11px] tabular-nums">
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
        <div className="text-muted-foreground pt-1">
          Target harian: {(settings.dailyPct * 100).toFixed(1)}% per PPL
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
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
  sub?: string
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'hover:bg-sidebar-accent flex items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors',
        active && 'bg-sidebar-accent ring-1 ring-sidebar-ring',
      )}
    >
      <div className="text-muted-foreground">{icon}</div>
      <div className="leading-tight">
        <div className="font-medium">{label}</div>
        {sub && <div className="text-muted-foreground text-[11px]">{sub}</div>}
      </div>
    </button>
  )
}
