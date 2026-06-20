import { Router } from "express"
import { and, asc, eq, like, or, sql } from "drizzle-orm"
import { z } from "zod"
import { db } from "../db/client"
import { dailyLogs, kecamatans, pmls, ppls, type Ppl } from "../db/schema"
import { requireAuth } from "../middleware"

export const adminRouter = Router()
adminRouter.use(requireAuth)

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function pplToDto(p: Ppl, realised: number) {
  return {
    id: p.id,
    kec: p.kec,
    pml: p.pml,
    name: p.name,
    target: p.target,
    realised,
    pct: p.target > 0 ? realised / p.target : 0,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }
}

const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  kec: z.string().trim().optional(),
  pml: z.string().trim().optional(),
})

/* -------------------------------------------------------------------------- */
/*  Static structure (for the form's kecamatan & PML dropdowns)              */
/* -------------------------------------------------------------------------- */

adminRouter.get("/structure", async (_req, res, next) => {
  try {
    const k = await db.select().from(kecamatans).orderBy(asc(kecamatans.kec))
    const p = await db
      .select()
      .from(pmls)
      .orderBy(asc(pmls.kec), asc(pmls.name))
    res.json({
      kecamatans: k.map((row) => ({ kec: row.kec, target: row.target })),
      pmls: p.map((row) => ({
        id: row.id,
        kec: row.kec,
        name: row.name,
        target: row.target,
      })),
    })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  List PPLs with their current realised total                                */
/* -------------------------------------------------------------------------- */

adminRouter.get("/users", async (req, res, next) => {
  try {
    const parsed = listQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() })
    }
    const { q, kec, pml } = parsed.data
    const conds = []
    if (kec) conds.push(eq(ppls.kec, kec))
    if (pml) conds.push(eq(ppls.pml, pml))
    if (q) {
      const term = `%${q.toLowerCase()}%`
      conds.push(
        or(
          like(sql`lower(${ppls.name})`, term),
          like(sql`lower(${ppls.pml})`, term)
        )
      )
    }
    const where = conds.length > 0 ? and(...conds) : undefined

    const rows = await db
      .select({
        id: ppls.id,
        kec: ppls.kec,
        pml: ppls.pml,
        name: ppls.name,
        target: ppls.target,
        createdAt: ppls.createdAt,
        updatedAt: ppls.updatedAt,
        realised: sql<number>`coalesce(sum(${dailyLogs.amount}), 0)`,
        logCount: sql<number>`count(${dailyLogs.pplId})`,
      })
      .from(ppls)
      .leftJoin(dailyLogs, eq(dailyLogs.pplId, ppls.id))
      .where(where)
      .groupBy(ppls.id)
      .orderBy(asc(ppls.kec), asc(ppls.pml), asc(ppls.name))

    res.json(
      rows.map((r) => ({
        id: r.id,
        kec: r.kec,
        pml: r.pml,
        name: r.name,
        target: r.target,
        realised: Number(r.realised) || 0,
        logCount: Number(r.logCount) || 0,
        pct: r.target > 0 ? (Number(r.realised) || 0) / r.target : 0,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      }))
    )
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  Single PPL                                                                 */
/* -------------------------------------------------------------------------- */

adminRouter.get("/users/:id", async (req, res, next) => {
  try {
    const [p] = await db.select().from(ppls).where(eq(ppls.id, req.params.id))
    if (!p) return res.status(404).json({ error: "PPL tidak ditemukan." })

    const [agg] = await db
      .select({
        realised: sql<number>`coalesce(sum(${dailyLogs.amount}), 0)`,
        logCount: sql<number>`count(${dailyLogs.pplId})`,
      })
      .from(dailyLogs)
      .where(eq(dailyLogs.pplId, p.id))

    res.json(pplToDto(p, Number(agg?.realised) || 0))
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  Create PPL                                                                 */
/* -------------------------------------------------------------------------- */

const createSchema = z.object({
  kec: z.string().min(1, "Kecamatan wajib diisi."),
  pml: z.string().min(1, "PML wajib diisi."),
  name: z.string().trim().min(1, "Nama wajib diisi.").max(200),
  target: z.coerce
    .number()
    .int("Target harus bilangan bulat.")
    .min(0, "Target minimal 0."),
})

adminRouter.post("/users", async (req, res, next) => {
  try {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() })
    }
    const { kec, pml, name, target } = parsed.data

    const [pmlRow] = await db
      .select()
      .from(pmls)
      .where(and(eq(pmls.kec, kec), eq(pmls.name, pml)))
    if (!pmlRow) {
      return res
        .status(400)
        .json({ error: `PML "${pml}" tidak ditemukan di kecamatan "${kec}".` })
    }

    const id = `${kec}::${name}`
    try {
      const [row] = await db
        .insert(ppls)
        .values({ id, kec, pml, name, target })
        .returning()
      res.status(201).json(pplToDto(row, 0))
    } catch (e) {
      if (
        typeof e === "object" &&
        e !== null &&
        "code" in e &&
        (e as { code?: string }).code === "23505"
      ) {
        return res.status(409).json({
          error: `PPL "${name}" sudah ada di kecamatan "${kec}".`,
        })
      }
      throw e
    }
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  Update / replace PPL                                                       */
/*                                                                            */
/*  When a PPL is replaced mid-census, we need to keep their daily logs       */
/*  attached. The id is derived from `${kec}::${name}`, so if either          */
/*  changes the id moves. We do this in a single transaction:                  */
/*    1. create the new ppls row                                              */
/*    2. point every daily_log at the new id (updating denormalised fields)  */
/*    3. delete the old ppls row                                              */
/* -------------------------------------------------------------------------- */

const updateSchema = z.object({
  kec: z.string().min(1).optional(),
  pml: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  target: z.coerce.number().int().min(0).optional(),
})

adminRouter.put("/users/:id", async (req, res, next) => {
  try {
    const parsed = updateSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() })
    }
    const updates = parsed.data
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "Tidak ada perubahan." })
    }

    const [existing] = await db
      .select()
      .from(ppls)
      .where(eq(ppls.id, req.params.id))
    if (!existing)
      return res.status(404).json({ error: "PPL tidak ditemukan." })

    const newKec = updates.kec ?? existing.kec
    const newPml = updates.pml ?? existing.pml
    const newName = updates.name ?? existing.name
    const newTarget = updates.target ?? existing.target
    const newId = `${newKec}::${newName}`

    // If they're moving the slot, the new (kec, pml) must exist.
    if (newKec !== existing.kec || newPml !== existing.pml) {
      const [pmlRow] = await db
        .select()
        .from(pmls)
        .where(and(eq(pmls.kec, newKec), eq(pmls.name, newPml)))
      if (!pmlRow) {
        return res.status(400).json({
          error: `PML "${newPml}" tidak ditemukan di kecamatan "${newKec}".`,
        })
      }
    }

    if (newId === existing.id) {
      // Just update mutable fields that didn't move the id.
      const patch: Partial<typeof ppls.$inferInsert> = {}
      if (updates.target !== undefined) patch.target = newTarget
      if (updates.pml !== undefined) patch.pml = newPml
      if (Object.keys(patch).length > 0) {
        await db.update(ppls).set(patch).where(eq(ppls.id, existing.id))
      }
    } else {
      // Mid-census replacement: the id moves, daily logs follow.
      const [conflict] = await db
        .select({ id: ppls.id })
        .from(ppls)
        .where(eq(ppls.id, newId))
      if (conflict) {
        return res.status(409).json({
          error: `PPL "${newName}" sudah ada di kecamatan "${newKec}".`,
        })
      }

      await db.transaction(async (tx) => {
        await tx.insert(ppls).values({
          id: newId,
          kec: newKec,
          pml: newPml,
          name: newName,
          target: newTarget,
        })
        await tx
          .update(dailyLogs)
          .set({
            pplId: newId,
            kec: newKec,
            pml: newPml,
            pplName: newName,
          })
          .where(eq(dailyLogs.pplId, existing.id))
        await tx.delete(ppls).where(eq(ppls.id, existing.id))
      })
    }

    const [row] = await db.select().from(ppls).where(eq(ppls.id, newId))
    const [agg] = await db
      .select({ realised: sql<number>`coalesce(sum(${dailyLogs.amount}), 0)` })
      .from(dailyLogs)
      .where(eq(dailyLogs.pplId, newId))
    res.json(pplToDto(row, Number(agg?.realised) || 0))
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  Delete PPL (cascades to their daily logs)                                  */
/* -------------------------------------------------------------------------- */

adminRouter.delete("/users/:id", async (req, res, next) => {
  try {
    const [existing] = await db
      .select()
      .from(ppls)
      .where(eq(ppls.id, req.params.id))
    if (!existing)
      return res.status(404).json({ error: "PPL tidak ditemukan." })

    let logsDeleted = 0
    await db.transaction(async (tx) => {
      const r = await tx
        .delete(dailyLogs)
        .where(eq(dailyLogs.pplId, existing.id))
      logsDeleted = r.rowCount ?? 0
      await tx.delete(ppls).where(eq(ppls.id, existing.id))
    })

    res.json({ id: existing.id, logsDeleted })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  Top-level stats for the admin dashboard header                            */
/* -------------------------------------------------------------------------- */

adminRouter.get("/stats", async (_req, res, next) => {
  try {
    const [agg] = await db
      .select({
        userCount: sql<number>`count(${ppls.id})`,
        target: sql<number>`coalesce(sum(${ppls.target}), 0)`,
        realised: sql<number>`coalesce((select sum(${dailyLogs.amount}) from ${dailyLogs}), 0)`,
      })
      .from(ppls)
    res.json({
      userCount: Number(agg?.userCount) || 0,
      target: Number(agg?.target) || 0,
      realised: Number(agg?.realised) || 0,
    })
  } catch (err) {
    next(err)
  }
})
