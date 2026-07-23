/**
 * Public HTTP API for the "Anomali Provinsi" page.
 *
 *   GET    /api/anomali-provinsi/perbaiki              all assignment ids
 *                                                        marked as "perbaiki"
 *   PUT    /api/anomali-provinsi/:assignmentId/perbaiki
 *                                                        mark as "perbaiki"
 *   DELETE /api/anomali-provinsi/:assignmentId/perbaiki
 *                                                        revert to "belum"
 *
 * The page is powered by a bundled CSV (`src/data/anomali37.csv`) that
 * the browser parses at build time. We do NOT denormalise the CSV into
 * Postgres; the DB only stores the user-controlled follow-up flag,
 * keyed by the CSV's `assignment_id`. Absence of a row means the
 * assignment is still "belum" (not yet).
 *
 * The flag has one explicit value today: "PERBAIKI". The `status`
 * column stays as text so we can add more values later without a
 * schema change (mirrors the original `anomali_tindak_lanjut` table).
 */
import { Router } from "express"
import { eq } from "drizzle-orm"
import { db } from "../db/client"
import { anomaliProvinsiTindakLanjut } from "../db/schema"

export const anomaliProvinsiRouter = Router()

const TINDAK_LANJUT_VALUES = ["PERBAIKI"] as const
type TindakLanjutProvinsi = (typeof TINDAK_LANJUT_VALUES)[number]

const TINDAK_LANJUT_SET = new Set<string>(TINDAK_LANJUT_VALUES)

function normaliseStatus(raw: string | null): TindakLanjutProvinsi | null {
  if (raw && TINDAK_LANJUT_SET.has(raw)) return raw as TindakLanjutProvinsi
  return null
}

/* -------------------------------------------------------------------------- */
/*  GET /api/anomali-provinsi/perbaiki                                         */
/* -------------------------------------------------------------------------- */

anomaliProvinsiRouter.get("/perbaiki", async (_req, res, next) => {
  try {
    const rows = await db
      .select({
        assignmentId: anomaliProvinsiTindakLanjut.assignmentId,
        status: anomaliProvinsiTindakLanjut.status,
        updatedAt: anomaliProvinsiTindakLanjut.updatedAt,
      })
      .from(anomaliProvinsiTindakLanjut)
    const items = rows
      .map((r) => ({
        assignmentId: r.assignmentId,
        status: normaliseStatus(r.status),
        updatedAt: r.updatedAt.toISOString(),
      }))
      .filter(
        (r): r is {
          assignmentId: string
          status: TindakLanjutProvinsi
          updatedAt: string
        } => r.status !== null
      )
    res.json({ items })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  PUT /api/anomali-provinsi/:assignmentId/perbaiki                            */
/* -------------------------------------------------------------------------- */

anomaliProvinsiRouter.put("/:assignmentId/perbaiki", async (req, res, next) => {
  try {
    const assignmentId = req.params.assignmentId
    if (!assignmentId) {
      return res.status(400).json({ error: "assignmentId wajib diisi." })
    }
    const [row] = await db
      .insert(anomaliProvinsiTindakLanjut)
      .values({
        assignmentId,
        status: "PERBAIKI",
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: anomaliProvinsiTindakLanjut.assignmentId,
        set: {
          status: "PERBAIKI",
          updatedAt: new Date(),
        },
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
})

/* -------------------------------------------------------------------------- */
/*  DELETE /api/anomali-provinsi/:assignmentId/perbaiki                         */
/* -------------------------------------------------------------------------- */

anomaliProvinsiRouter.delete(
  "/:assignmentId/perbaiki",
  async (req, res, next) => {
    try {
      const assignmentId = req.params.assignmentId
      if (!assignmentId) {
        return res.status(400).json({ error: "assignmentId wajib diisi." })
      }
      await db
        .delete(anomaliProvinsiTindakLanjut)
        .where(eq(anomaliProvinsiTindakLanjut.assignmentId, assignmentId))
      res.json({ assignmentId, status: null })
    } catch (err) {
      next(err)
    }
  }
)
