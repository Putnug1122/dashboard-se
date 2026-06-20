import type { DailyLog, Kecamatan, PPL, Settings } from "@/types"
import { CENSUS_END, CENSUS_START, DEFAULT_SETTINGS } from "@/types"

export type StoreState = {
  settings: Settings
  logs: DailyLog[]
}

type Listener = () => void

const listeners = new Set<Listener>()

/** In-memory cache of the structure. Hydrated from /api/seed on first call. */
let kecamatansCache: Kecamatan[] | null = null
let pplsCache: PPL[] | null = null

let state: StoreState = {
  settings: DEFAULT_SETTINGS,
  logs: [],
}
let loaded = false
let inflight: Promise<void> | null = null

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const base = import.meta.env.VITE_API_BASE_URL ?? ""
  const url = base ? base.replace(/\/$/, "") + path : path
  const res = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new Error(`API ${path} failed (${res.status}): ${body}`)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

function buildPpls(kecamatans: Kecamatan[]): PPL[] {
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
  return ppls
}

function emit() {
  for (const l of listeners) l()
}

function buildKey(kec: string, pplId: string, date: string) {
  return `${kec}::${pplId}::${date}`
}

export async function loadFromServer(): Promise<void> {
  if (loaded) return
  if (inflight) return inflight
  inflight = (async () => {
    const [kecs, logs] = await Promise.all([
      api<Kecamatan[]>("/api/seed"),
      api<Array<Omit<DailyLog, "key">>>(`/api/seed/logs`),
    ])
    kecamatansCache = kecs
    pplsCache = buildPpls(kecs)
    state = {
      settings: {
        dailyPct: 0.015,
        censusStart: CENSUS_START,
        censusEnd: CENSUS_END,
      },
      logs: logs.map((l) => ({ ...l, key: buildKey(l.kec, l.pplId, l.date) })),
    }
    loaded = true
    emit()
  })()
  try {
    await inflight
  } finally {
    inflight = null
  }
}

export const store = {
  getState: () => state,
  getSeed() {
    if (!kecamatansCache) {
      return { ppls: [] as PPL[], kecamatans: [] as Kecamatan[] }
    }
    if (!pplsCache) pplsCache = buildPpls(kecamatansCache)
    return { ppls: pplsCache, kecamatans: kecamatansCache }
  },
  subscribe(l: Listener) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
  async refresh() {
    loaded = false
    await loadFromServer()
  },
  async upsertLog(input: Omit<DailyLog, "key"> & { key?: string }) {
    const key = input.key ?? buildKey(input.kec, input.pplId, input.date)
    const optimistic: DailyLog = { ...input, key }
    const logs = state.logs.filter((l) => l.key !== key).concat(optimistic)
    state = { ...state, logs }
    emit()
    try {
      await api(`/api/seed/logs`, {
        method: "POST",
        body: JSON.stringify({
          pplId: input.pplId,
          kec: input.kec,
          pml: input.pml,
          pplName: input.pplName,
          date: input.date,
          amount: input.amount,
          note: input.note,
        }),
      })
    } catch (err) {
      console.error(err)
    }
  },
  async setLogAmount(pplId: string, date: string, amount: number) {
    const seed = this.getSeed()
    const ppl = seed.ppls.find((p) => p.id === pplId)
    if (!ppl) return
    const key = buildKey(ppl.kec, pplId, date)
    let logs: DailyLog[]
    if (amount <= 0) {
      logs = state.logs.filter((l) => l.key !== key)
    } else {
      const next: DailyLog = {
        key,
        kec: ppl.kec,
        pplId,
        pml: ppl.pml,
        pplName: ppl.name,
        date,
        amount,
      }
      logs = state.logs.filter((l) => l.key !== key).concat(next)
    }
    state = { ...state, logs }
    emit()
    try {
      await api(`/api/seed/logs`, {
        method: "POST",
        body: JSON.stringify({
          pplId,
          kec: ppl.kec,
          pml: ppl.pml,
          pplName: ppl.name,
          date,
          amount,
        }),
      })
    } catch (err) {
      console.error(err)
    }
  },
  async deleteLog(key: string) {
    const existing = state.logs.find((l) => l.key === key)
    state = { ...state, logs: state.logs.filter((l) => l.key !== key) }
    emit()
    if (!existing) return
    try {
      await api(
        `/api/seed/logs/${encodeURIComponent(existing.pplId)}/${encodeURIComponent(existing.date)}`,
        { method: "DELETE" }
      )
    } catch (err) {
      console.error(err)
    }
  },
  async bulkSetLogs(
    entries: Array<{ pplId: string; date: string; amount: number }>
  ) {
    const seed = this.getSeed()
    const pplMap = new Map(seed.ppls.map((p) => [p.id, p]))
    let logs = [...state.logs]
    for (const e of entries) {
      const ppl = pplMap.get(e.pplId)
      if (!ppl) continue
      const key = buildKey(ppl.kec, e.pplId, e.date)
      if (e.amount <= 0) {
        logs = logs.filter((l) => l.key !== key)
      } else {
        const next: DailyLog = {
          key,
          kec: ppl.kec,
          pplId: e.pplId,
          pml: ppl.pml,
          pplName: ppl.name,
          date: e.date,
          amount: e.amount,
        }
        logs = logs.filter((l) => l.key !== key).concat(next)
      }
    }
    state = { ...state, logs }
    emit()
    try {
      await api(`/api/seed/logs/bulk`, {
        method: "POST",
        body: JSON.stringify({ entries }),
      })
    } catch (err) {
      console.error(err)
    }
  },
}

import { useSyncExternalStore } from "react"

export function useStore<T>(selector: (s: StoreState) => T): T {
  return useSyncExternalStore(
    (l) => store.subscribe(l),
    () => selector(store.getState()),
    () => selector({ settings: DEFAULT_SETTINGS, logs: [] })
  )
}
