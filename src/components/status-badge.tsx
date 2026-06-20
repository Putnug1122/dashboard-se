import { Badge } from "@/components/ui/badge"
import { statusFor } from "@/types"
import { cn } from "@/lib/utils"

type Props = {
  pct: number
  className?: string
}

export function StatusBadge({ pct, className }: Props) {
  const s = statusFor(pct)
  const colorMap: Record<string, string> = {
    selesai:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
    hampir: "bg-lime-100 text-lime-800 dark:bg-lime-900/40 dark:text-lime-200",
    setengah:
      "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
    berjalan: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200",
    belum: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  }
  return (
    <Badge
      variant="secondary"
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[11px] font-medium",
        colorMap[s.key],
        className
      )}
    >
      <span className="mr-1">{s.emoji}</span>
      {s.label}
    </Badge>
  )
}
