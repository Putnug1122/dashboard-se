/**
 * Public HTTP API for the "Anomali Data" page.
 *
 *   GET /api/anomali                       paginated, filtered list of anomali
 *   GET /api/anomali/summary               totals for the summary cards
 *   GET /api/anomali/kecamatan             distinct kecamatan names
 *   GET /api/anomali/petugas               distinct PPL & PML names
 *   GET /api/anomali/status-assignment     distinct assignment status aliases
 *   PUT /api/anomali/:id/tindak-lanjut     update follow-up status
 *   POST /api/anomali/sync                 trigger a sync (admin only)
 *
 * Location is denormalised straight from the source dumps down to SLS /
 * sub-SLS level: `namaKecamatan`, `namaDesa`, `kodeSls`, `namaSls`,
 * `kodeSubsls`. The officers responsible for a listing (`ppl`, `pml`) are
 * also read straight off the row — the publisher started shipping them
 * directly instead of only an `id_petugas` to look up. `korwil` is present
 * in the source dumps too but intentionally not synced/exposed here.
 *
 * The list rows are further enriched in JS using the in-memory snapshot
 * (`server/lib/anomali-datatable.ts`):
 *   - `namaPetugas`              ← the row's own `ppl`, falling back to
 *                                  `progress.json` by `id_petugas` for
 *                                  legacy rows that still rely on it
 *   - `namaTercantumResolved`    ← anomali's own `nama_tercantum`, falling
 *                                  back to the datatable's `data1` by
 *                                  `assignment_id`
 *   - `statusAssignment`         ← datatable's `assignmentStatusAlias` for
 *                                  the anomali's `assignment_id` (e.g.
 *                                  "OPEN", "DRAFT", "APPROVED BY Pengawas")
 *
 * Both enrichment sources are gated behind `ANOMALI_LOOKUP_ENABLED` (env).
 * On production builds the source JSON files are not shipped, so the
 * flag defaults to `false` and the lookups are empty (the API still
 * works, just without the resolved names). The data flow is:
 *
 *   local machine  →  `pnpm db:sync-anomali`  →  Postgres
 *   prod API       →  read directly from Postgres
 *
 * `tindakLanjut` is nullable: an anomali is "belum ditindaklanjuti"
 * until a user explicitly clicks one of the action buttons. The summary
 * card `totalBelumDitindaklanjuti` is `rows - rejected - solved`.
 */
import { Router } from "express"
import { and, asc, eq, inArray, isNull, like, notInArray, or, sql } from "drizzle-orm"
import { z } from "zod"
import { db } from "../db/client"
import { anomali, anomaliTindakLanjut } from "../db/schema"
import { requireAuth } from "../middleware"
import { runAnomaliSync } from "../scripts/sync-anomali"
import {
  getAnomaliDatatable,
  listAssignmentStatusAliases,
  resolveAssignmentStatus,
  resolveNamaPetugas,
  resolveNamaTercantum,
} from "../lib/anomali-datatable"

export const anomaliRouter = Router()

const TINDAK_LANJUT_VALUES = [
  "REJECTED",
  "SOLVED",
] as const

type TindakLanjut = (typeof TINDAK_LANJUT_VALUES)[number]

const TINDAK_LANJUT_SET = new Set<string>(TINDAK_LANJUT_VALUES)

function isSourceType(v: string): v is "keluarga" | "usaha" {
  return v === "keluarga" || v === "usaha"
}

type DbAnomaliRow = {
  id: string
  sourceType: "keluarga" | "usaha"
  anomaliNo: number
  anomaliTitle: string
  assignmentId: string | null
  namaTercantum: string | null
  linkFasih: string | null
  idPetugas: string | null
  email: string | null
  namaKecamatan: string | null
  namaDesa: string | null
  kodeSls: string | null
  namaSls: string | null
  kodeSubsls: string | null
  ppl: string | null
  pml: string | null
  status: string | null
  isResolved: boolean
}

const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  kec: z.string().trim().optional(),
  source: z
    .string()
    .optional()
    .transform((v) => (v && v !== "all" ? v : undefined))
    .refine((v) => v === undefined || isSourceType(v), {
      message: "source must be 'keluarga' or 'usaha'",
    }),
  /**
   * Status filter. `BELUM` matches anomali with no follow-up status set
   * yet (the user hasn't clicked a button). `REJECTED` and `SOLVED`
   * match the two explicit states. `undefined` / `all` =
   * no filter.
   */
  status: z
    .string()
    .optional()
    .transform((v) => {
      if (!v || v === "all") return undefined
      if (v === "BELUM") return "BELUM"
      if (TINDAK_LANJUT_SET.has(v)) return v as TindakLanjut
      return v
    })
    .refine(
      (v) =>
        v === undefined ||
        v === "BELUM" ||
        TINDAK_LANJUT_SET.has(v as string),
      { message: "status must be BELUM, REJECTED or SOLVED" }
    ),
  /**
   * Filter by the assignment's status (from the datatable). Pass
   * "all" or leave empty for no filter. The valid values come from
   * the datatable's `assignmentStatusAlias` (e.g. "OPEN", "DRAFT",
   * "APPROVED BY Pengawas"). Anomali whose `assignment_id` cannot be
   * resolved through the datatable are treated as having no
   * assignment status; pass "__UNKNOWN__" to match those.
   */
  statusAssignment: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v !== "all" ? v : undefined)),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  /**
   * Filter by PPL (pencacah) name. Empty string / "all" / undefined = no
   * filter. "__UNKNOWN__" matches rows where `ppl` is null.
   */
  ppl: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v !== "all" ? v : undefined)),
  /**
   * Filter by PML (pengawas) name. Empty string / "all" / undefined = no
   * filter. "__UNKNOWN__" matches rows where `pml` is null.
   */
  pml: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v !== "all" ? v : undefined)),
  /**
   * Filter by the JSON-file's `is_resolved` flag (true/false).
   * "true" / "false" come in as strings, anything else (including
   * "all" / undefined / empty) is treated as no filter.
   */
  isResolved: z
    .string()
    .trim()
    .optional()
    .transform((v) => {
      if (!v || v === "all") return undefined
      if (v === "true") return true
      if (v === "false") return false
      return undefined
    })
    .refine((v) => v === undefined || typeof v === "boolean", {
      message: "isResolved must be 'true', 'false' or 'all'",
    }),
})

type ListFilters = z.infer<typeof listQuerySchema>

function buildListConditions(f: ListFilters) {
  const conds = []
  if (f.kec && f.kec !== "all") {
    conds.push(eq(anomali.namaKecamatan, f.kec))
  }
  if (f.source) {
    conds.push(eq(anomali.sourceType, f.source))
  }
  if (f.ppl) {
    conds.push(
      f.ppl === "__UNKNOWN__"
        ? isNull(anomali.ppl)
        : eq(anomali.ppl, f.ppl)
    )
  }
  if (f.pml) {
    conds.push(
      f.pml === "__UNKNOWN__"
        ? isNull(anomali.pml)
        : eq(anomali.pml, f.pml)
    )
  }
  if (typeof f.isResolved === "boolean") {
    conds.push(eq(anomali.isResolved, f.isResolved))
  }
  if (f.q) {
    const term = `%${f.q.toLowerCase()}%`
    conds.push(
      or(
        like(sql`lower(${anomali.anomaliTitle})`, term),
        like(sql`lower(coalesce(${anomali.namaTercantum}, ''))`, term),
        like(sql`lower(coalesce(${anomali.namaKecamatan}, ''))`, term),
        like(sql`lower(coalesce(${anomali.namaDesa}, ''))`, term),
        like(sql`lower(coalesce(${anomali.namaSls}, ''))`, term),
        like(sql`lower(coalesce(${anomali.ppl}, ''))`, term),
        like(sql`lower(coalesce(${anomali.pml}, ''))`, term),
        like(sql`lower(${anomali.sourceType})`, term),
        like(sql`lower(${anomali.anomaliNo}::text)`, term)
      )
    )
  }
  return conds
}

function normaliseStatus(raw: string | null): TindakLanjut | null {
  if (raw && TINDAK_LANJUT_SET.has(raw)) return raw as TindakLanjut
  return null
}

function enrichRow(
  row: DbAnomaliRow,
  snap: Awaited<ReturnType<typeof getAnomaliDatatable>>
) {
  const status = resolveAssignmentStatus(snap, row.assignmentId)
  return {
    id: row.id,
    sourceType: row.sourceType,
    anomaliNo: row.anomaliNo,
    anomaliTitle: row.anomaliTitle,
    assignmentId: row.assignmentId,
    namaTercantum: row.namaTercantum,
    linkFasih: row.linkFasih,
    idPetugas: row.idPetugas,
    email: row.email,
    namaKecamatan: row.namaKecamatan,
    namaDesa: row.namaDesa,
    kodeSls: row.kodeSls,
    namaSls: row.namaSls,
    kodeSubsls: row.kodeSubsls,
    ppl: row.ppl,
    pml: row.pml,
    namaTercantumResolved: resolveNamaTercantum(
      snap,
      row.namaTercantum,
      row.assignmentId
    ),
    // Prefer the officer name that ships directly on the anomali row
    // (`ppl`); fall back to the old progress.json lookup by `id_petugas`
    // for any legacy rows that still rely on it.
    namaPetugas: row.ppl ?? resolveNamaPetugas(snap, row.idPetugas),
    statusAssignment: status?.alias ?? null,
    statusAssignmentId: status?.id ?? null,
    tindakLanjut: normaliseStatus(row.status),
    isResolved: row.isResolved,
  }
}

/**
 * Combine the row filters with the status filter. `BELUM` means
 * "no tindak_lanjut row exists", which is `isNull(anomaliTindakLanjut.status)`.
 */
function withStatusFilter(
  baseWhere: ReturnType<typeof and>,
  statusFilter: ListFilters["status"]
) {
  if (statusFilter === undefined) return baseWhere
  if (statusFilter === "BELUM") {
    return baseWhere
      ? and(baseWhere, isNull(anomaliTindakLanjut.status))
      : isNull(anomaliTindakLanjut.status)
  }
  return baseWhere
    ? and(baseWhere, eq(anomaliTindakLanjut.status, statusFilter))
    : eq(anomaliTindakLanjut.status, statusFilter)
}

/**
 * Build the SQL `in (…ids)` filter for the assignment-status dropdown.
 * The status lives in the in-memory snapshot (not in Postgres), so we
 * look up the set of assignment ids that match the chosen alias and
 * add a SQL `in` clause. For `__UNKNOWN__` we match assignments whose
 * id is either NULL or not in the snapshot.
 */
function assignmentStatusCondition(
  snap: Awaited<ReturnType<typeof getAnomaliDatatable>>,
  statusAssignment: string | undefined
) {
  if (statusAssignment === undefined) return undefined
  if (statusAssignment === "__UNKNOWN__") {
    const known = Array.from(snap.byAssignmentStatus.keys())
    if (known.length === 0) {
      // No snapshot loaded — every anomali is "unknown" w.r.t. status.
      return undefined
    }
    return or(
      isNull(anomali.assignmentId),
      notInArray(anomali.assignmentId, known)
    )
  }
  const ids: string[] = []
  for (const [id, s] of snap.byAssignmentStatus) {
    if (s.alias === statusAssignment) ids.push(id)
  }
  if (ids.length === 0) {
    // Force a no-match so the user sees an empty list rather than the
    // unfiltered result. (eq(in empty) would match everything.)
    return eq(sql`1`, 0)
  }
  return inArray(anomali.assignmentId, ids)
}

/* -------------------------------------------------------------------------- */
/*  GET /api/anomali/summary                                                   */
/* -------------------------------------------------------------------------- */

anomaliRouter.get("/kecamatan", async (_req, res, next) => {
  try {
    const rows = await db
      .selectDistinct({ namaKecamatan: anomali.namaKecamatan })
      .from(anomali)
    const names = rows
      .map((r) => r.namaKecamatan)
      .filter((n): n is string => typeof n === "string" && n.length > 0)
      .sort((a, b) => a.localeCompare(b))
    res.json({ items: names })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  GET /api/anomali/petugas                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Returns the distinct PPL and PML names that appear in the anomali
 * table. Used to populate the PPL & PML filter dropdowns on the page.
 * Names are deduplicated, blanks dropped, and sorted alphabetically.
 */
anomaliRouter.get("/petugas", async (_req, res, next) => {
  try {
    const rows = await db
      .selectDistinct({ ppl: anomali.ppl, pml: anomali.pml })
      .from(anomali)
    const ppl = new Set<string>()
    const pml = new Set<string>()
    for (const r of rows) {
      if (typeof r.ppl === "string" && r.ppl.length > 0) ppl.add(r.ppl)
      if (typeof r.pml === "string" && r.pml.length > 0) pml.add(r.pml)
    }
    res.json({
      ppl: Array.from(ppl).sort((a, b) => a.localeCompare(b)),
      pml: Array.from(pml).sort((a, b) => a.localeCompare(b)),
    })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  GET /api/anomali/status-assignment                                        */
/* -------------------------------------------------------------------------- */

anomaliRouter.get("/status-assignment", async (_req, res, next) => {
  try {
    const snap = await getAnomaliDatatable()
    const aliases = listAssignmentStatusAliases(snap)
    res.json({ items: aliases })
  } catch (err) {
    next(err)
  }
})

anomaliRouter.get("/summary", async (_req, res, next) => {
  try {
    const rows = await db
      .select({
        sourceType: anomali.sourceType,
        namaKecamatan: anomali.namaKecamatan,
        status: anomaliTindakLanjut.status,
      })
      .from(anomali)
      .leftJoin(
        anomaliTindakLanjut,
        eq(anomaliTindakLanjut.anomaliId, anomali.id)
      )

    let totalKeluarga = 0
    let totalUsaha = 0
    let totalRejected = 0
    let totalSolved = 0
    let totalBelum = 0
    let totalResolved = 0
    let totalUnresolved = 0
    const kecCounts = new Map<string, number>()
    const isResolvedRows = await db
      .select({ isResolved: anomali.isResolved })
      .from(anomali)

    for (const r of rows) {
      if (r.sourceType === "keluarga") totalKeluarga += 1
      else if (r.sourceType === "usaha") totalUsaha += 1

      const s = normaliseStatus(r.status)
      if (s === "REJECTED") totalRejected += 1
      else if (s === "SOLVED") totalSolved += 1
      else totalBelum += 1

      if (r.namaKecamatan) {
        kecCounts.set(
          r.namaKecamatan,
          (kecCounts.get(r.namaKecamatan) ?? 0) + 1
        )
      }
    }

    for (const r of isResolvedRows) {
      if (r.isResolved) totalResolved += 1
      else totalUnresolved += 1
    }

    let topKecamatan: { name: string; count: number } | null = null
    for (const [name, count] of kecCounts) {
      if (!topKecamatan || count > topKecamatan.count) {
        topKecamatan = { name, count }
      }
    }

    res.json({
      total: rows.length,
      totalKeluarga,
      totalUsaha,
      totalRejected,
      totalSolved,
      totalBelumDitindaklanjuti: totalBelum,
      totalResolved,
      totalUnresolved,
      totalKecamatan: kecCounts.size,
      topKecamatan,
    })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  GET /api/anomali  (paged, filtered list)                                   */
/* -------------------------------------------------------------------------- */

anomaliRouter.get("/", async (req, res, next) => {
  try {
    const parsed = listQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() })
    }
    const f = parsed.data
    // The assignment-status filter is keyed off the in-memory snapshot,
    // so load it before building the WHERE clause.
    const snap = await getAnomaliDatatable()
    const conds = buildListConditions(f)
    const baseWhere = conds.length > 0 ? and(...conds) : undefined
    const statusCond = assignmentStatusCondition(snap, f.statusAssignment)
    const whereWithStatusAndAssignment = statusCond
      ? baseWhere
        ? and(baseWhere, statusCond)
        : statusCond
      : baseWhere
    const whereWithTindak = withStatusFilter(
      whereWithStatusAndAssignment,
      f.status
    )

    const totalRow = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(anomali)
      .leftJoin(
        anomaliTindakLanjut,
        eq(anomaliTindakLanjut.anomaliId, anomali.id)
      )
      .where(whereWithTindak)
    const total = Number(totalRow[0]?.n ?? 0)
    const totalPages = Math.max(1, Math.ceil(total / f.pageSize))

    const dbRows = (await db
      .select({
        id: anomali.id,
        sourceType: anomali.sourceType,
        anomaliNo: anomali.anomaliNo,
        anomaliTitle: anomali.anomaliTitle,
        assignmentId: anomali.assignmentId,
        namaTercantum: anomali.namaTercantum,
        linkFasih: anomali.linkFasih,
        idPetugas: anomali.idPetugas,
        email: anomali.email,
        namaKecamatan: anomali.namaKecamatan,
        namaDesa: anomali.namaDesa,
        kodeSls: anomali.kodeSls,
        namaSls: anomali.namaSls,
        kodeSubsls: anomali.kodeSubsls,
        ppl: anomali.ppl,
        pml: anomali.pml,
        isResolved: anomali.isResolved,
        status: anomaliTindakLanjut.status,
      })
      .from(anomali)
      .leftJoin(
        anomaliTindakLanjut,
        eq(anomaliTindakLanjut.anomaliId, anomali.id)
      )
      .where(whereWithTindak)
      .orderBy(
        asc(anomali.namaKecamatan),
        asc(anomali.sourceType),
        asc(anomali.anomaliNo),
        asc(anomali.id)
      )
      .limit(f.pageSize)
      .offset((f.page - 1) * f.pageSize)) as DbAnomaliRow[]

    const items = dbRows.map((r) => enrichRow(r, snap))

    res.json({
      items,
      total,
      page: f.page,
      pageSize: f.pageSize,
      totalPages,
    })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  PUT /api/anomali/:id/tindak-lanjut                                         */
/* -------------------------------------------------------------------------- */

const tindakLanjutSchema = z.object({
  status: z.enum(TINDAK_LANJUT_VALUES),
})

anomaliRouter.put("/:id/tindak-lanjut", async (req, res, next) => {
  try {
    const parsed = tindakLanjutSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() })
    }
    const id = req.params.id
    const [exists] = await db
      .select({ id: anomali.id })
      .from(anomali)
      .where(eq(anomali.id, id))
    if (!exists) {
      return res.status(404).json({ error: "Anomali tidak ditemukan." })
    }

    const [row] = await db
      .insert(anomaliTindakLanjut)
      .values({
        anomaliId: id,
        status: parsed.data.status,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: anomaliTindakLanjut.anomaliId,
        set: {
          status: parsed.data.status,
          updatedAt: new Date(),
        },
      })
      .returning()
    res.json(row)
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------------------------- */
/*  POST /api/anomali/sync  (admin only)                                       */
/* -------------------------------------------------------------------------- */

anomaliRouter.post("/sync", requireAuth, async (req, res, next) => {
  try {
    const full = req.query.full === "true"
    res.status(202).json({ started: true, full })
    setImmediate(() => {
      runAnomaliSync({ full, silent: false }).catch((err) => {
        console.error("[anomali/sync] background sync failed", err)
      })
    })
  } catch (err) {
    next(err)
  }
})
