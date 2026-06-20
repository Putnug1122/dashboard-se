import { Router } from "express"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "../db/client"
import { settings } from "../db/schema"

export const settingsRouter = Router()

const SETTINGS_ID = 1

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const pctStr = z
  .string()
  .regex(/^0(\.\d+)?$|^1(\.0+)?$/)
  .max(8)

const putSchema = z.object({
  dailyPct: pctStr.optional(),
  censusStart: dateStr.optional(),
  censusEnd: dateStr.optional(),
})

function toDto(row: typeof settings.$inferSelect) {
  return {
    dailyPct: row.dailyPct,
    censusStart: String(row.censusStart),
    censusEnd: String(row.censusEnd),
  }
}

settingsRouter.get("/", async (_req, res, next) => {
  try {
    let [row] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, SETTINGS_ID))
    if (!row) {
      const [inserted] = await db
        .insert(settings)
        .values({
          id: SETTINGS_ID,
          dailyPct: "0.015",
          censusStart: "2026-06-15",
          censusEnd: "2026-08-31",
        })
        .onConflictDoNothing()
        .returning()
      row =
        inserted ??
        (
          await db.select().from(settings).where(eq(settings.id, SETTINGS_ID))
        ).at(0)
    }
    res.json(toDto(row!))
  } catch (err) {
    next(err)
  }
})

settingsRouter.put("/", async (req, res, next) => {
  try {
    const parsed = putSchema.safeParse(req.body)
    if (!parsed.success)
      return res.status(400).json({ error: parsed.error.flatten() })
    const { sql } = await import("drizzle-orm")
    const patch: Record<string, unknown> = { updatedAt: sql`now()` }
    if (parsed.data.dailyPct !== undefined)
      patch.dailyPct = parsed.data.dailyPct
    if (parsed.data.censusStart !== undefined)
      patch.censusStart = parsed.data.censusStart
    if (parsed.data.censusEnd !== undefined)
      patch.censusEnd = parsed.data.censusEnd

    const [row] = await db
      .insert(settings)
      .values({
        id: SETTINGS_ID,
        dailyPct: parsed.data.dailyPct ?? "0.015",
        censusStart: parsed.data.censusStart ?? "2026-06-15",
        censusEnd: parsed.data.censusEnd ?? "2026-08-31",
      })
      .onConflictDoUpdate({
        target: settings.id,
        set: patch,
      })
      .returning()
    res.json(toDto(row))
  } catch (err) {
    next(err)
  }
})
