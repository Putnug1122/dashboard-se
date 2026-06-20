export type PPL = {
  id: string
  name: string
  target: number
  pml: string
  kec: string
}

/** PPL as it appears in the seed file / API seed response (no derived id/pml/kec). */
export type SeedPpl = {
  name: string
  target: number
}

export type PML = {
  name: string
  target: number
  ppls: SeedPpl[]
}

export type Kecamatan = {
  kec: string
  target: number
  pmls: PML[]
}

export type DailyLog = {
  /** key = `${kec}::${pplId}::${YYYY-MM-DD}` */
  key: string
  kec: string
  pplId: string
  pml: string
  pplName: string
  /** ISO date YYYY-MM-DD */
  date: string
  /** FASIH completed that day */
  amount: number
  note?: string
}

export type Settings = {
  dailyPct: number
  censusStart: string
  censusEnd: string
}

export const DEFAULT_SETTINGS: Settings = {
  dailyPct: 0.015,
  censusStart: "2026-06-15",
  censusEnd: "2026-08-31",
}

/** Hardcoded daily target per PPL (1,5% of total target). */
export const DAILY_TARGET_PCT = 0.015

/** Hardcoded census window — only these dates are valid for daily inputs. */
export const CENSUS_START = "2026-06-15"
export const CENSUS_END = "2026-08-31"

export function statusFor(pct: number): {
  key: "selesai" | "hampir" | "setengah" | "berjalan" | "belum"
  label: string
  emoji: string
} {
  if (pct >= 1) return { key: "selesai", label: "Selesai", emoji: "✅" }
  if (pct >= 0.75) return { key: "hampir", label: "Hampir", emoji: "🔄" }
  if (pct >= 0.5) return { key: "setengah", label: "Setengah", emoji: "🟡" }
  if (pct > 0) return { key: "berjalan", label: "Berjalan", emoji: "🔵" }
  return { key: "belum", label: "Belum", emoji: "⚪" }
}
