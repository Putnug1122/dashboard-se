import seedRaw from '@/data/seed.json'
import type { DailyLog, Kecamatan, PPL, Settings } from '@/types'
import { DEFAULT_SETTINGS } from '@/types'

export type StoreState = {
  settings: Settings
  logs: DailyLog[]
}

const STORAGE_KEY = 'dashboard-se::v1'

export function buildSeed(): { ppls: PPL[]; kecamatans: Kecamatan[] } {
  const kecamatans = seedRaw as Kecamatan[]
  const ppls: PPL[] = []
  for (const k of kecamatans) {
    for (const p of k.pmls) {
      for (const pp of p.ppls) {
        ppls.push({
          id: `${k.kec}::${pp.name}`,
          name: pp.name,
          target: pp.target,
          pml: p.name,
          kec: k.kec,
        })
      }
    }
  }
  return { ppls, kecamatans }
}

function load(): StoreState {
  if (typeof window === 'undefined') {
    return { settings: DEFAULT_SETTINGS, logs: [] }
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { settings: DEFAULT_SETTINGS, logs: [] }
    const parsed = JSON.parse(raw) as Partial<StoreState>
    return {
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    }
  } catch {
    return { settings: DEFAULT_SETTINGS, logs: [] }
  }
}

function save(state: StoreState) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

type Listener = () => void
const listeners = new Set<Listener>()

let state: StoreState = load()
const seedBuilt = buildSeed()

function emit() {
  save(state)
  for (const l of listeners) l()
}

export const store = {
  getState: () => state,
  getSeed: () => seedBuilt,
  subscribe(l: Listener) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  setDailyPct(pct: number) {
    state = { ...state, settings: { ...state.settings, dailyPct: pct } }
    emit()
  },
  reset() {
    state = { settings: DEFAULT_SETTINGS, logs: [] }
    emit()
  },
  upsertLog(input: Omit<DailyLog, 'key'> & { key?: string }) {
    const key =
      input.key ?? `${input.kec}::${input.pplId}::${input.date}`
    const existingIdx = state.logs.findIndex((l) => l.key === key)
    const next: DailyLog = {
      key,
      kec: input.kec,
      pplId: input.pplId,
      pml: input.pml,
      pplName: input.pplName,
      date: input.date,
      amount: input.amount,
      note: input.note,
    }
    const logs = [...state.logs]
    if (existingIdx >= 0) logs[existingIdx] = next
    else logs.push(next)
    state = { ...state, logs }
    emit()
  },
  setLogAmount(pplId: string, date: string, amount: number) {
    const ppl = seedBuilt.ppls.find((p) => p.id === pplId)
    if (!ppl) return
    const key = `${ppl.kec}::${pplId}::${date}`
    const existingIdx = state.logs.findIndex((l) => l.key === key)
    if (amount <= 0 && existingIdx >= 0) {
      const logs = state.logs.filter((l) => l.key !== key)
      state = { ...state, logs }
      emit()
      return
    }
    const log: DailyLog = {
      key,
      kec: ppl.kec,
      pplId,
      pml: ppl.pml,
      pplName: ppl.name,
      date,
      amount,
    }
    const logs = [...state.logs]
    if (existingIdx >= 0) logs[existingIdx] = log
    else logs.push(log)
    state = { ...state, logs }
    emit()
  },
  deleteLog(key: string) {
    state = { ...state, logs: state.logs.filter((l) => l.key !== key) }
    emit()
  },
  bulkSetLogs(entries: Array<{ pplId: string; date: string; amount: number }>) {
    const pplMap = new Map(seedBuilt.ppls.map((p) => [p.id, p]))
    const logs = [...state.logs]
    for (const e of entries) {
      const ppl = pplMap.get(e.pplId)
      if (!ppl) continue
      const key = `${ppl.kec}::${e.pplId}::${e.date}`
      if (e.amount <= 0) {
        const idx = logs.findIndex((l) => l.key === key)
        if (idx >= 0) logs.splice(idx, 1)
        continue
      }
      const next: DailyLog = {
        key,
        kec: ppl.kec,
        pplId: e.pplId,
        pml: ppl.pml,
        pplName: ppl.name,
        date: e.date,
        amount: e.amount,
      }
      const idx = logs.findIndex((l) => l.key === key)
      if (idx >= 0) logs[idx] = next
      else logs.push(next)
    }
    state = { ...state, logs }
    emit()
  },
}

/** Sync subscription hook (no zustand needed) */
import { useSyncExternalStore } from 'react'

export function useStore<T>(selector: (s: StoreState) => T): T {
  return useSyncExternalStore(
    (l) => store.subscribe(l),
    () => selector(store.getState()),
    () => selector({ settings: DEFAULT_SETTINGS, logs: [] }),
  )
}
