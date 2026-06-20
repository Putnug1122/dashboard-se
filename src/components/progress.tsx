import { cn } from "@/lib/utils"
import { statusFor } from "@/types"
import { pct as fmtPct } from "@/lib/format"

type Props = {
  value: number
  className?: string
  showLabel?: boolean
  /** 0..1 */
  max?: number
}

export function Progress({ value, className, showLabel, max = 1 }: Props) {
  const pct = Math.max(0, Math.min(max, value))
  const ratio = max > 0 ? pct / max : 0
  const status = statusFor(ratio)
  const color =
    status.key === "selesai"
      ? "bg-emerald-500"
      : status.key === "hampir"
        ? "bg-lime-500"
        : status.key === "setengah"
          ? "bg-amber-500"
          : status.key === "berjalan"
            ? "bg-sky-500"
            : "bg-zinc-300 dark:bg-zinc-700"
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full transition-all", color)}
          style={{ width: `${Math.min(100, ratio * 100)}%` }}
        />
      </div>
      {showLabel && (
        <span className="w-14 text-right text-xs font-medium text-foreground tabular-nums">
          {fmtPct(ratio)}
        </span>
      )}
    </div>
  )
}
