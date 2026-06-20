import { Router } from "express"
import { eq, asc, inArray, and } from "drizzle-orm"
import { z } from "zod"
import { db } from "../db/client"
import { kecamatans, pmls, ppls, type Ppl } from "../db/schema"

type SeedPpl = { name: string; target: number }
type SeedPml = { name: string; target: number; ppls: SeedPpl[] }
type SeedKecamatan = { kec: string; target: number; pmls: SeedPml[] }

export const seedRouter = Router()

/** Build the same shape the frontend used to build from seed.json. */
seedRouter.get("/", async (_req, res, next) => {
  try {
    const kecRows = await db
      .select()
      .from(kecamatans)
      .orderBy(asc(kecamatans.kec))
    const pmlRows = await db.select().from(pmls)
    const pplRows = await db.select().from(ppls)

    if (kecRows.length === 0) {
      res.json([] as SeedKecamatan[])
      return
    }

    const pplsByKecPml = new Map<string, Ppl[]>()
    for (const p of pplRows) {
      const key = `${p.kec}::${p.pml}`
      const arr = pplsByKecPml.get(key) ?? []
      arr.push(p)
      pplsByKecPml.set(key, arr)
    }

    const pmlsByKec = new Map<string, typeof pmlRows>()
    for (const pm of pmlRows) {
      const arr = pmlsByKec.get(pm.kec) ?? []
      arr.push(pm)
      pmlsByKec.set(pm.kec, arr)
    }

    const result: SeedKecamatan[] = kecRows.map((k) => {
      const ks = k.kec
      const pmlList: SeedPml[] = (pmlsByKec.get(ks) ?? []).map((pm) => ({
        name: pm.name,
        target: pm.target,
        ppls: (pplsByKecPml.get(`${ks}::${pm.name}`) ?? []).map((p) => ({
          name: p.name,
          target: p.target,
        })),
      }))
      return { kec: k.kec, target: k.target, pmls: pmlList }
    })

    res.json(result)
  } catch (err) {
    next(err)
  }
})

const logQuerySchema = z.object({
  pplId: z.string().optional(),
  date: z.string().optional(),
  kec: z.string().optional(),
})

seedRouter.get("/logs", async (req, res, next) => {
  try {
    const parsed = logQuerySchema.safeParse(req.query)
    if (!parsed.success)
      return res.status(400).json({ error: parsed.error.flatten() })
    const { pplId, date, kec } = parsed.data
    const { dailyLogs } = await import("../db/schema")
    const conds = []
    if (pplId) conds.push(eq(dailyLogs.pplId, pplId))
    if (date) conds.push(eq(dailyLogs.date, date))
    if (kec) conds.push(eq(dailyLogs.kec, kec))
    const where = conds.length > 0 ? and(...conds) : undefined
    const rows = await db
      .select()
      .from(dailyLogs)
      .where(where)
      .orderBy(asc(dailyLogs.date))
    res.json(rows)
  } catch (err) {
    next(err)
  }
})

const upsertLogSchema = z.object({
  pplId: z.string().min(1),
  kec: z.string().min(1),
  pml: z.string().min(1),
  pplName: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().int().min(0),
  note: z.string().optional(),
})

seedRouter.post("/logs", async (req, res, next) => {
  try {
    const parsed = upsertLogSchema.safeParse(req.body)
    if (!parsed.success)
      return res.status(400).json({ error: parsed.error.flatten() })
    const { dailyLogs } = await import("../db/schema")
    const { sql } = await import("drizzle-orm")
    const v = parsed.data
    if (v.amount === 0) {
      await db
        .delete(dailyLogs)
        .where(and(eq(dailyLogs.pplId, v.pplId), eq(dailyLogs.date, v.date)))
      return res.status(204).end()
    }
    const [row] = await db
      .insert(dailyLogs)
      .values(v)
      .onConflictDoUpdate({
        target: [dailyLogs.pplId, dailyLogs.date],
        set: {
          kec: v.kec,
          pml: v.pml,
          pplName: v.pplName,
          amount: v.amount,
          note: v.note,
          updatedAt: sql`now()`,
        },
      })
      .returning()
    res.status(201).json(row)
  } catch (err) {
    next(err)
  }
})

const bulkSchema = z.object({
  entries: z
    .array(
      z.object({
        pplId: z.string().min(1),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        amount: z.number().int().min(0),
      })
    )
    .min(1),
})

seedRouter.post("/logs/bulk", async (req, res, next) => {
  try {
    const parsed = bulkSchema.safeParse(req.body)
    if (!parsed.success)
      return res.status(400).json({ error: parsed.error.flatten() })
    const { dailyLogs } = await import("../db/schema")
    const { sql } = await import("drizzle-orm")

    const pplIds = Array.from(new Set(parsed.data.entries.map((e) => e.pplId)))
    const pplRows = pplIds.length
      ? await db.select().from(ppls).where(inArray(ppls.id, pplIds))
      : []
    const pplMap = new Map(pplRows.map((p) => [p.id, p]))

    let upserts = 0
    let deletes = 0
    for (const e of parsed.data.entries) {
      const ppl = pplMap.get(e.pplId)
      if (!ppl) continue
      if (e.amount === 0) {
        const r = await db
          .delete(dailyLogs)
          .where(and(eq(dailyLogs.pplId, e.pplId), eq(dailyLogs.date, e.date)))
        deletes += r.rowCount ?? 0
      } else {
        await db
          .insert(dailyLogs)
          .values({
            pplId: e.pplId,
            date: e.date,
            kec: ppl.kec,
            pml: ppl.pml,
            pplName: ppl.name,
            amount: e.amount,
          })
          .onConflictDoUpdate({
            target: [dailyLogs.pplId, dailyLogs.date],
            set: {
              kec: ppl.kec,
              pml: ppl.pml,
              pplName: ppl.name,
              amount: e.amount,
              updatedAt: sql`now()`,
            },
          })
        upserts += 1
      }
    }
    res.json({ upserts, deletes })
  } catch (err) {
    next(err)
  }
})

seedRouter.delete("/logs/:pplId/:date", async (req, res, next) => {
  try {
    const { dailyLogs } = await import("../db/schema")
    const r = await db
      .delete(dailyLogs)
      .where(
        and(
          eq(dailyLogs.pplId, req.params.pplId),
          eq(dailyLogs.date, req.params.date)
        )
      )
    res.json({ deleted: r.rowCount ?? 0 })
  } catch (err) {
    next(err)
  }
})

seedRouter.delete("/logs", async (_req, res, next) => {
  try {
    const { sql } = await import("drizzle-orm")
    await db.execute(sql`truncate table daily_logs`)
    res.status(204).end()
  } catch (err) {
    next(err)
  }
})
