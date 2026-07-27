/**
 * Public HTTP API for the "Anomali Pertanian" page.
 *
 *   GET    /api/anomali-pertanian/perbaiki              all assignment ids
 *                                                        marked as "perbaiki"
 *   PUT    /api/anomali-pertanian/:assignmentId/perbaiki
 *                                                        mark as "perbaiki"
 *   DELETE /api/anomali-pertanian/:assignmentId/perbaiki
 *                                                        revert to "belum"
 *
 * The page is powered by a bundled CSV (`src/data/anomalipadi.csv`) that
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
import { anomaliPertanianTindakLanjut } from "../db/schema"

export const anomaliPertanianRouter = Router()

const TINDAK_LANJUT_VALUES = ["PERBAIKI"] as const
type TindakLanjutPertanian = (typeof TINDAK_LANJUT_VALUES)[number]

const TINDAK_LANJUT_SET = new Set<string>(TINDAK_LANJUT_VALUES)

function normaliseStatus(raw: string | null): TindakLanjutPertanian | null {
  if (raw && TINDAK_LANJUT_SET.has(raw)) return raw as TindakLanjutPertanian
  return null
}

/* -------------------------------------------------------------------------- */
/*  GET /api/anomali-pertanian/perbaiki                                         */
/* -------------------------------------------------------------------------- */

anomaliPertanianRouter.get("/perbaiki", async (_req, res, next) => {
  try {
    const rows = await db
      .select({
        assignmentId: anomaliPertanianTindakLanjut.assignmentId,
        status: anomaliPertanianTindakLanjut.status,
        updatedAt: anomaliPertanianTindakLanjut.updatedAt,
      })
      .from(anomaliPertanianTindakLanjut)
    const items = rows
      .map((r) => ({
        assignmentId: r.assignmentId,
        status: normaliseStatus(r.status),
        updatedAt: r.updatedAt.toISOString(),
      }))
      .filter(
        (r): r is {
          assignmentId: string
          status: TindakLanjutPertanian
          updatedAt: string
        } => r.status !== null
      )
    res.json({ items })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  PUT /api/anomali-pertanian/:assignmentId/perbaiki                            */
/* -------------------------------------------------------------------------- */

anomaliPertanianRouter.put(
  "/:assignmentId/perbaiki",
  async (req, res, next) => {
    try {
      const assignmentId = req.params.assignmentId
      if (!assignmentId) {
        return res.status(400).json({ error: "assignmentId wajib diisi." })
      }
      const [row] = await db
        .insert(anomaliPertanianTindakLanjut)
        .values({
          assignmentId,
          status: "PERBAIKI",
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: anomaliPertanianTindakLanjut.assignmentId,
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
  }
)

/* -------------------------------------------------------------------------- */
/*  DELETE /api/anomali-pertanian/:assignmentId/perbaiki                         */
/* -------------------------------------------------------------------------- */

anomaliPertanianRouter.delete(
  "/:assignmentId/perbaiki",
  async (req, res, next) => {
    try {
      const assignmentId = req.params.assignmentId
      if (!assignmentId) {
        return res.status(400).json({ error: "assignmentId wajib diisi." })
      }
      await db
        .delete(anomaliPertanianTindakLanjut)
        .where(eq(anomaliPertanianTindakLanjut.assignmentId, assignmentId))
      res.json({ assignmentId, status: null })
    } catch (err) {
      next(err)
    }
  }
)
