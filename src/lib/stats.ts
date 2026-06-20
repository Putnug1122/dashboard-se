import { store } from "./store"
import type { Kecamatan, PML, PPL } from "@/types"
import { statusFor } from "@/types"

export type PplStats = {
  ppl: PPL
  realised: number
  pct: number
  statusKey: ReturnType<typeof statusFor>["key"]
  status: ReturnType<typeof statusFor>
}

export type PmlStats = {
  name: string
  target: number
  realised: number
  pct: number
  ppls: PplStats[]
}

export type KecStats = {
  kec: string
  target: number
  realised: number
  pct: number
  pplCount: number
  pmlCount: number
  pmls: PmlStats[]
}

export function buildKecStats(
  kec: Kecamatan,
  logs: { pplId: string; amount: number }[]
): KecStats {
  const logMap = new Map<string, number>()
  for (const l of logs) {
    logMap.set(l.pplId, (logMap.get(l.pplId) ?? 0) + l.amount)
  }
  const pmls: PmlStats[] = kec.pmls.map((pm: PML) => {
    const ppls: PplStats[] = pm.ppls.map((pp) => {
      const pplId = `${kec.kec}::${pp.name}`
      const realised = logMap.get(pplId) ?? 0
      const pct = pp.target > 0 ? realised / pp.target : 0
      const status = statusFor(pct)
      return {
        ppl: {
          id: pplId,
          name: pp.name,
          target: pp.target,
          pml: pm.name,
          kec: kec.kec,
        },
        realised,
        pct,
        statusKey: status.key,
        status,
      }
    })
    const realised = ppls.reduce((a, b) => a + b.realised, 0)
    const pct = pm.target > 0 ? realised / pm.target : 0
    return {
      name: pm.name,
      target: pm.target,
      realised,
      pct,
      ppls,
    }
  })
  const realised = pmls.reduce((a, b) => a + b.realised, 0)
  const pct = kec.target > 0 ? realised / kec.target : 0
  return {
    kec: kec.kec,
    target: kec.target,
    realised,
    pct,
    pplCount: pmls.reduce((a, b) => a + b.ppls.length, 0),
    pmlCount: pmls.length,
    pmls,
  }
}

/** Build a unified log list keyed by stable ppl id "kec::name" */
export function getAllLogs() {
  return store.getState().logs
}
