"use client"

import { useMemo, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { fmtDateLong } from "@/lib/format"

type Props = {
  value: string | null
  onChange: (iso: string) => void
  /** ISO date (YYYY-MM-DD) — earliest selectable date. */
  min: string
  /** ISO date (YYYY-MM-DD) — latest selectable date. */
  max: string
  /** Element that opens the calendar. */
  children: React.ReactNode
  /** Optional class for the trigger wrapper. */
  className?: string
  /** Alignment of the popover relative to the trigger. */
  align?: "start" | "center" | "end"
}

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
]

const DAYS_ID_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"]

function parseISO(iso: string): Date {
  return new Date(iso + "T00:00:00")
}

function toISO(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1)
}

export function DatePickerCalendar({
  value,
  onChange,
  min,
  max,
  children,
  className,
  align = "start",
}: Props) {
  const minDate = useMemo(() => parseISO(min), [min])
  const maxDate = useMemo(() => parseISO(max), [max])
  const today = useMemo(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), d.getDate())
  }, [])

  const initialMonth = useMemo(() => {
    if (value) return parseISO(value)
    if (today >= minDate && today <= maxDate) return today
    return startOfMonth(minDate)
  }, [value, today, minDate, maxDate])

  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState<Date>(initialMonth)
  const [viewYear, setViewYear] = useState<number>(initialMonth.getFullYear())

  // Build the 6x7 grid of day cells for the month shown in viewMonth.
  const grid = useMemo(() => {
    const first = startOfMonth(viewMonth)
    const startWeekday = first.getDay() // 0 = Sun
    const daysInMonth = new Date(
      viewMonth.getFullYear(),
      viewMonth.getMonth() + 1,
      0
    ).getDate()
    const cells: Array<{ date: Date | null; iso: string | null }> = []
    for (let i = 0; i < startWeekday; i++) cells.push({ date: null, iso: null })
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), d)
      cells.push({ date: dt, iso: toISO(dt) })
    }
    while (cells.length % 7 !== 0) cells.push({ date: null, iso: null })
    return cells
  }, [viewMonth])

  const selectedDate = value ? parseISO(value) : null

  const canGoPrev = useMemo(() => {
    const prev = addMonths(viewMonth, -1)
    const prevEnd = new Date(prev.getFullYear(), prev.getMonth() + 1, 0)
    return prevEnd >= minDate
  }, [viewMonth, minDate])

  const canGoNext = useMemo(() => {
    const next = addMonths(viewMonth, 1)
    return next <= maxDate
  }, [viewMonth, maxDate])

  // Years list for the year picker (clamp to the selectable range).
  const yearOptions = useMemo(() => {
    const minY = minDate.getFullYear()
    const maxY = maxDate.getFullYear()
    const out: number[] = []
    for (let y = minY; y <= maxY; y++) out.push(y)
    return out
  }, [minDate, maxDate])

  const monthOptions = useMemo(() => {
    const y = viewYear
    const out: { value: number; label: string; disabled: boolean }[] = []
    for (let m = 0; m < 12; m++) {
      const monthStart = new Date(y, m, 1)
      const monthEnd = new Date(y, m + 1, 0)
      const disabled = monthEnd < minDate || monthStart > maxDate
      out.push({ value: m, label: MONTHS_ID[m], disabled })
    }
    return out
  }, [viewYear, minDate, maxDate])

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o && value) {
          const d = parseISO(value)
          setViewMonth(d)
          setViewYear(d.getFullYear())
        } else if (o) {
          setViewMonth(initialMonth)
          setViewYear(initialMonth.getFullYear())
        }
      }}
    >
      <PopoverTrigger asChild className={className}>
        {children}
      </PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={6}
        className="w-[18rem] p-3 sm:w-[20rem]"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!canGoPrev}
              onClick={() => {
                const next = addMonths(viewMonth, -1)
                setViewMonth(next)
                setViewYear(next.getFullYear())
              }}
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft />
            </Button>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Bulan"
                value={viewMonth.getMonth()}
                onChange={(e) => {
                  const m = Number(e.target.value)
                  setViewMonth(new Date(viewYear, m, 1))
                }}
                className="h-8 rounded-md border bg-background px-2 text-sm font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {monthOptions.map((m) => (
                  <option key={m.value} value={m.value} disabled={m.disabled}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Tahun"
                value={viewYear}
                onChange={(e) => {
                  const y = Number(e.target.value)
                  setViewYear(y)
                  setViewMonth(new Date(y, viewMonth.getMonth(), 1))
                }}
                className="h-8 rounded-md border bg-background px-2 text-sm font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!canGoNext}
              onClick={() => {
                const next = addMonths(viewMonth, 1)
                setViewMonth(next)
                setViewYear(next.getFullYear())
              }}
              aria-label="Bulan berikutnya"
            >
              <ChevronRight />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {DAYS_ID_SHORT.map((d) => (
              <div
                key={d}
                className="py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
              >
                {d}
              </div>
            ))}
            {grid.map((cell, i) => {
              if (!cell.date || !cell.iso) {
                return <div key={i} className="size-9 sm:size-10" />
              }
              const disabled = cell.date < minDate || cell.date > maxDate
              const isSelected = selectedDate
                ? isSameDay(cell.date, selectedDate)
                : false
              const isToday = isSameDay(cell.date, today)
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onChange(cell.iso!)
                    setOpen(false)
                  }}
                  className={cn(
                    "mx-auto flex size-9 items-center justify-center rounded-md text-sm transition-colors sm:size-10",
                    "focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                    disabled
                      ? "cursor-not-allowed text-muted-foreground/40 line-through"
                      : "cursor-pointer hover:bg-accent hover:text-accent-foreground",
                    isSelected &&
                      "bg-primary font-semibold text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground",
                    !isSelected &&
                      isToday &&
                      !disabled &&
                      "ring-1 ring-primary/40"
                  )}
                  aria-label={fmtDateLong(cell.iso)}
                  aria-pressed={isSelected}
                >
                  {cell.date.getDate()}
                </button>
              )
            })}
          </div>

          <div className="flex items-center justify-between border-t pt-2 text-[11px] text-muted-foreground">
            <span>
              Periode: {fmtDateLong(min)} – {fmtDateLong(max)}
            </span>
            {value && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                }}
                className="font-medium text-primary hover:underline"
              >
                Pilih
              </button>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
