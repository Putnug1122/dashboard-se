import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import type { ReactNode } from "react"

type KpiCardProps = {
  title: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: "default" | "primary" | "success" | "warning" | "danger"
}

const toneMap: Record<NonNullable<KpiCardProps["tone"]>, string> = {
  default: "bg-card",
  primary: "bg-primary/5 ring-primary/20",
  success:
    "bg-emerald-50 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-900/40",
  warning:
    "bg-amber-50 ring-amber-200 dark:bg-amber-950/30 dark:ring-amber-900/40",
  danger: "bg-rose-50 ring-rose-200 dark:bg-rose-950/30 dark:ring-rose-900/40",
}

export function KpiCard({
  title,
  value,
  hint,
  icon,
  tone = "default",
}: KpiCardProps) {
  return (
    <Card className={cn("gap-2 py-4 ring-1 ring-inset", toneMap[tone])}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 px-4 pb-1">
        <CardTitle className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {title}
        </CardTitle>
        {icon && <div className="text-muted-foreground">{icon}</div>}
      </CardHeader>
      <CardContent className="px-4">
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        {hint && (
          <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
        )}
      </CardContent>
    </Card>
  )
}
