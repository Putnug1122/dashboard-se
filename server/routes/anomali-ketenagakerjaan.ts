import { Router } from "express"
import { eq } from "drizzle-orm"
import { db } from "../db/client"
import { anomaliKetenagakerjaanTindakLanjut } from "../db/schema"

export const anomaliKetenagakerjaanRouter = Router()

const TINDAK_LANJUT_VALUES = ["PERBAIKI"] as const
type TindakLanjutKetenagakerjaan = (typeof TINDAK_LANJUT_VALUES)[number]

const TINDAK_LANJUT_SET = new Set<string>(TINDAK_LANJUT_VALUES)

function normaliseStatus(
  raw: string | null
): TindakLanjutKetenagakerjaan | null {
  if (raw && TINDAK_LANJUT_SET.has(raw))
    return raw as TindakLanjutKetenagakerjaan
  return null
}

anomaliKetenagakerjaanRouter.get("/perbaiki", async (_req, res, next) => {
  try {
    const rows = await db
      .select({
        assignmentId: anomaliKetenagakerjaanTindakLanjut.assignmentId,
        status: anomaliKetenagakerjaanTindakLanjut.status,
        updatedAt: anomaliKetenagakerjaanTindakLanjut.updatedAt,
      })
      .from(anomaliKetenagakerjaanTindakLanjut)
    const items = rows
      .map((r) => ({
        assignmentId: r.assignmentId,
        status: normaliseStatus(r.status),
        updatedAt: r.updatedAt.toISOString(),
      }))
      .filter(
        (
          r
        ): r is {
          assignmentId: string
          status: TindakLanjutKetenagakerjaan
          updatedAt: string
        } => r.status !== null
      )
    res.json({ items })
  } catch (err) {
    next(err)
  }
})

anomaliKetenagakerjaanRouter.put(
  "/:assignmentId/perbaiki",
  async (req, res, next) => {
    try {
      const assignmentId = req.params.assignmentId
      if (!assignmentId) {
        return res.status(400).json({ error: "assignmentId wajib diisi." })
      }
      const [row] = await db
        .insert(anomaliKetenagakerjaanTindakLanjut)
        .values({
          assignmentId,
          status: "PERBAIKI",
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: anomaliKetenagakerjaanTindakLanjut.assignmentId,
          set: { status: "PERBAIKI", updatedAt: new Date() },
        })
        .returning()
      res.json({
        assignmentId: row.assignmentId,
        status: normaliseStatus(row.status),
        updatedAt: row.updatedAt.toISOString(),
      })
    } catch (err) {
      next(err)
    }
  }
)

anomaliKetenagakerjaanRouter.delete(
  "/:assignmentId/perbaiki",
  async (req, res, next) => {
    try {
      const assignmentId = req.params.assignmentId
      if (!assignmentId) {
        return res.status(400).json({ error: "assignmentId wajib diisi." })
      }
      await db
        .delete(anomaliKetenagakerjaanTindakLanjut)
        .where(
          eq(anomaliKetenagakerjaanTindakLanjut.assignmentId, assignmentId)
        )
      res.json({ assignmentId, status: null })
    } catch (err) {
      next(err)
    }
  }
)
