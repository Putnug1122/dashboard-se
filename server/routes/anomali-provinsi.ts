/**
 * Public HTTP API for the "Anomali Provinsi" page.
 *
 *   GET    /api/anomali-provinsi/perbaiki
 *                        all (assignment, anomaly) pairs marked "perbaiki"
 *   PUT    /api/anomali-provinsi/:assignmentId/:anomalyId/perbaiki
 *                        mark one (assignment, anomaly) as "perbaiki"
 *   DELETE /api/anomali-provinsi/:assignmentId/:anomalyId/perbaiki
 *                        revert one (assignment, anomaly) to "belum"
 *
 * The page is powered by bundled CSVs (`src/data/fatal-error/*.csv`) that
 * the browser parses at build time. We do NOT denormalise the CSVs into
 * Postgres; the DB only stores the user-controlled follow-up flag, keyed
 * by the CSV's `assignment_id` AND `anomaly_id`. The anomaly id matters:
 * the same assignment can appear in several anomaly CSVs, and each
 * anomaly is fixed independently. Absence of a row means "belum".
 *
 * The flag has one explicit value today: "PERBAIKI". The `status`
 * column stays as text so we can add more values later without a
 * schema change (mirrors the original `anomali_tindak_lanjut` table).
 */
import { Router } from "express"
import { and, eq } from "drizzle-orm"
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
        anomalyId: anomaliProvinsiTindakLanjut.anomalyId,
        status: anomaliProvinsiTindakLanjut.status,
        updatedAt: anomaliProvinsiTindakLanjut.updatedAt,
      })
      .from(anomaliProvinsiTindakLanjut)
    const items = rows
      .map((r) => ({
        assignmentId: r.assignmentId,
        anomalyId: r.anomalyId,
        status: normaliseStatus(r.status),
        updatedAt: r.updatedAt.toISOString(),
      }))
      .filter(
        (r): r is {
          assignmentId: string
          anomalyId: string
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
/*  PUT /api/anomali-provinsi/:assignmentId/:anomalyId/perbaiki                 */
/* -------------------------------------------------------------------------- */

anomaliProvinsiRouter.put(
  "/:assignmentId/:anomalyId/perbaiki",
  async (req, res, next) => {
    try {
      const { assignmentId, anomalyId } = req.params
      if (!assignmentId || !anomalyId) {
        return res
          .status(400)
          .json({ error: "assignmentId dan anomalyId wajib diisi." })
      }
      const [row] = await db
        .insert(anomaliProvinsiTindakLanjut)
        .values({
          assignmentId,
          anomalyId,
          status: "PERBAIKI",
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            anomaliProvinsiTindakLanjut.assignmentId,
            anomaliProvinsiTindakLanjut.anomalyId,
          ],
          set: {
            status: "PERBAIKI",
            updatedAt: new Date(),
          },
        })
        .returning()
      res.json({
        assignmentId: row.assignmentId,
        anomalyId: row.anomalyId,
        status: normaliseStatus(row.status),
        updatedAt: row.updatedAt.toISOString(),
      })
    } catch (err) {
      next(err)
    }
  }
)

/* -------------------------------------------------------------------------- */
/*  DELETE /api/anomali-provinsi/:assignmentId/:anomalyId/perbaiki              */
/* -------------------------------------------------------------------------- */

anomaliProvinsiRouter.delete(
  "/:assignmentId/:anomalyId/perbaiki",
  async (req, res, next) => {
    try {
      const { assignmentId, anomalyId } = req.params
      if (!assignmentId || !anomalyId) {
        return res
          .status(400)
          .json({ error: "assignmentId dan anomalyId wajib diisi." })
      }
      await db
        .delete(anomaliProvinsiTindakLanjut)
        .where(
          and(
            eq(anomaliProvinsiTindakLanjut.assignmentId, assignmentId),
            eq(anomaliProvinsiTindakLanjut.anomalyId, anomalyId)
          )
        )
      res.json({ assignmentId, anomalyId, status: null })
    } catch (err) {
      next(err)
    }
  }
)
