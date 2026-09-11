import {
  pgTable,
  text,
  integer,
  date,
  timestamp,
  primaryKey,
  uniqueIndex,
  smallint,
  uuid,
  index,
  boolean,
} from "drizzle-orm/pg-core"

/** Stable ppl id used by the frontend: `${kec}::${pplName}`. */
export const ppls = pgTable(
  "ppls",
  {
    id: text("id").notNull(),
    kec: text("kec").notNull(),
    pml: text("pml").notNull(),
    name: text("name").notNull(),
    target: integer("target").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.id] }),
    nameKecUnique: uniqueIndex("ppls_name_kec_unique").on(t.kec, t.name),
  })
)

export const kecamatans = pgTable("kecamatans", {
  kec: text("kec").primaryKey(),
  target: integer("target").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
})

/** A "pml" row is a PML belonging to a kecamatan. The pair (kec, pml) is unique. */
export const pmls = pgTable(
  "pmls",
  {
    id: text("id").notNull(),
    kec: text("kec").notNull(),
    name: text("name").notNull(),
    target: integer("target").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.id] }),
    kecNameUnique: uniqueIndex("pmls_kec_name_unique").on(t.kec, t.name),
  })
)

/**
 * One log row per (ppl, date). Frontend logic currently replaces the value
 * for that day, so we model it as a single row per day rather than appending.
 */
export const dailyLogs = pgTable(
  "daily_logs",
  {
    pplId: text("ppl_id").notNull(),
    /** ISO date YYYY-MM-DD */
    date: date("date").notNull(),
    /** Denormalised for fast lookups, but the source of truth is ppls.kec/pml/name. */
    kec: text("kec").notNull(),
    pml: text("pml").notNull(),
    pplName: text("ppl_name").notNull(),
    amount: integer("amount").notNull(),
    note: text("note"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.pplId, t.date] }),
  })
)

/** Settings is a single-row table. */
export const settings = pgTable("settings", {
  id: smallint("id").primaryKey(),
  dailyPct: text("daily_pct").notNull(),
  censusStart: date("census_start").notNull(),
  censusEnd: date("census_end").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
})

export type Ppl = typeof ppls.$inferSelect
export type NewPpl = typeof ppls.$inferInsert
export type Kecamatan = typeof kecamatans.$inferSelect
export type NewKecamatan = typeof kecamatans.$inferInsert
export type Pml = typeof pmls.$inferSelect
export type NewPml = typeof pmls.$inferInsert
export type DailyLog = typeof dailyLogs.$inferSelect
export type NewDailyLog = typeof dailyLogs.$inferInsert
export type Settings = typeof settings.$inferSelect
export type NewSettings = typeof settings.$inferInsert

/** Admin user — owns the back-office. Logged in via email + password. */
export const adminUsers = pgTable("admin_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
})

/** Long-lived session token (kept server-side so it can be revoked). */
export const adminSessions = pgTable("admin_sessions", {
  token: text("token").primaryKey(),
  adminId: uuid("admin_id")
    .notNull()
    .references(() => adminUsers.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
})

export type AdminUser = typeof adminUsers.$inferSelect
export type NewAdminUser = typeof adminUsers.$inferInsert
export type AdminSession = typeof adminSessions.$inferSelect
export type NewAdminSession = typeof adminSessions.$inferInsert

/* -------------------------------------------------------------------------- */
/*  Anomali data                                                              */
/*                                                                            */
/*  Two tables:                                                               */
/*   - `anomali`                  one row per anomali (id == anomali's `id`)  */
/*   - `anomali_tindak_lanjut`    user-controlled follow-up status, keyed by  */
/*                                anomali id. Survives re-syncs because the   */
/*                                anomali id is stable across re-imports.    */
/*                                                                            */
/*  The huge `src/data/datatable/*.json` dumps are NOT imported. We use them  */
/*  only as an in-memory lookup table for missing officer / listing names,   */
/*  loaded once at server boot (see `server/lib/anomali-datatable.ts`).      */
/* -------------------------------------------------------------------------- */

/**
 * One row per anomali from keluarga/usaha dumps. `id` is the same as the
 * `id` field in the source JSON so re-imports upsert by PK and a row that
 * disappears from the JSON can be safely deleted.
 */
export const anomali = pgTable(
  "anomali",
  {
    id: text("id").primaryKey(),
    sourceTable: text("source_table").notNull(),
    sourceType: text("source_type").notNull(),
    anomaliNo: integer("anomali_no").notNull(),
    idIndikator: integer("id_indikator").notNull(),
    anomaliTitle: text("anomali_title").notNull(),
    assignmentId: text("assignment_id"),
    namaTercantum: text("nama_tercantum"),
    linkFasih: text("link_fasih"),
    idPetugas: text("id_petugas"),
    email: text("email"),
    namaProvinsi: text("nama_provinsi"),
    namaKabupaten: text("nama_kabupaten"),
    namaKecamatan: text("nama_kecamatan"),
    namaDesa: text("nama_desa"),
    /** SLS code, e.g. "0001" — pairs with `kodeSubsls` to form the full SLS code. */
    kodeSls: text("kode_sls"),
    /** SLS name, e.g. "DUSUN I". */
    namaSls: text("nama_sls"),
    /** Sub-SLS code, e.g. "00". */
    kodeSubsls: text("kode_subsls"),
    /** PPL (pencacah) name responsible for this listing, straight from the source dump. */
    ppl: text("ppl"),
    /** PML (pengawas) name responsible for this listing, straight from the source dump. */
    pml: text("pml"),
    level6Code: text("level_6_code"),
    kodeWilayah: text("kode_wilayah"),
    isResolved: boolean("is_resolved").notNull().default(false),
    sourceFile: text("source_file").notNull(),
    /** sha256 of the anomali row JSON; lets us skip re-upserts when nothing changed. */
    contentHash: text("content_hash").notNull(),
    ingestedAt: timestamp("ingested_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    assignmentIdx: index("anomali_assignment_idx").on(t.assignmentId),
    idPetugasIdx: index("anomali_id_petugas_idx").on(t.idPetugas),
    kecamatanIdx: index("anomali_kecamatan_idx").on(t.namaKecamatan),
    sourceTypeIdx: index("anomali_source_type_idx").on(t.sourceType),
  })
)

/**
 * User-controlled follow-up status for an anomali. One row per anomali
 * (PK = anomali id). Survives re-syncs because it joins by the stable
 * anomali id. If an anomali row is deleted, the cascade keeps this tidy.
 *
 * `status` is a free-text flag; valid values are:
 *   - `REJECTED`  — admin rejected the anomali
 *   - `SOLVED`    — admin marked the anomali solved
 *   - (row absent) — belum ada tindak lanjut
 */
export const anomaliTindakLanjut = pgTable("anomali_tindak_lanjut", {
  anomaliId: text("anomali_id")
    .primaryKey()
    .references(() => anomali.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
})

export type Anomali = typeof anomali.$inferSelect
export type NewAnomali = typeof anomali.$inferInsert
export type AnomaliTindakLanjut = typeof anomaliTindakLanjut.$inferSelect
export type NewAnomaliTindakLanjut = typeof anomaliTindakLanjut.$inferInsert

/* -------------------------------------------------------------------------- */
/*  Anomali Provinsi (sample CSV from src/data/anomali37.csv)                  */
/*                                                                            */
/*  The CSV is bundled in the SPA (no separate ingest needed). We only keep   */
/*  a side table for the user-controlled "perbaiki" indicator, keyed by the  */
/*  CSV's `assignment_id`. Absence of a row means "belum" (not yet).         */
/* -------------------------------------------------------------------------- */

/**
 * One row per (assignment_id, anomaly_id) pair that has been marked as
 * "perbaiki" (fixed) by the user. `status` is a free-text flag; the only
 * valid value today is `PERBAIKI`. Keying by both columns matters: the
 * same assignment can appear in several anomaly CSVs (e.g. anomali44 and
 * anomali45), and each anomaly is fixed independently. The table is
 * intentionally separate from the source CSV: we don't denormalise the
 * row data into Postgres, only the follow-up flag the user has set, so
 * adding/removing CSV columns doesn't require a migration.
 */
export const anomaliProvinsiTindakLanjut = pgTable(
  "anomali_provinsi_tindak_lanjut",
  {
    assignmentId: text("assignment_id").notNull(),
    anomalyId: text("anomaly_id").notNull(),
    status: text("status").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.assignmentId, t.anomalyId] }),
  })
)

export type AnomaliProvinsiTindakLanjut =
  typeof anomaliProvinsiTindakLanjut.$inferSelect
export type NewAnomaliProvinsiTindakLanjut =
  typeof anomaliProvinsiTindakLanjut.$inferInsert

/* -------------------------------------------------------------------------- */
/*  Anomali Pertanian (sample CSV from src/data/anomalipadi.csv)               */
/*                                                                            */
/*  Same shape as the provinsi table above, but for the agriculture (padi)    */
/*  sample. Kept in a separate table so the user-controlled "perbaiki" mark   */
/*  for one page does not bleed into the other.                               */
/* -------------------------------------------------------------------------- */

/**
 * One row per assignment_id that has been marked as "perbaiki" (fixed)
 * by the user on the Pertanian page. `status` is a free-text flag; the
 * only valid value today is `PERBAIKI`. The table is intentionally
 * separate from the source CSV: we don't denormalise the row data into
 * Postgres, only the follow-up flag the user has set, so adding/removing
 * CSV columns doesn't require a migration.
 */
export const anomaliPertanianTindakLanjut = pgTable(
  "anomali_pertanian_tindak_lanjut",
  {
    assignmentId: text("assignment_id").primaryKey(),
    status: text("status").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  }
)

export type AnomaliPertanianTindakLanjut =
  typeof anomaliPertanianTindakLanjut.$inferSelect
export type NewAnomaliPertanianTindakLanjut =
  typeof anomaliPertanianTindakLanjut.$inferInsert

/* -------------------------------------------------------------------------- */
/*  Anomali Ketenagakerjaan (CSV from src/data/ketenagakerjaan/*.csv)         */
/* -------------------------------------------------------------------------- */

export const anomaliKetenagakerjaanTindakLanjut = pgTable(
  "anomali_ketenagakerjaan_tindak_lanjut",
  {
    assignmentId: text("assignment_id").primaryKey(),
    status: text("status").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  }
)

export type AnomaliKetenagakerjaanTindakLanjut =
  typeof anomaliKetenagakerjaanTindakLanjut.$inferSelect
export type NewAnomaliKetenagakerjaanTindakLanjut =
  typeof anomaliKetenagakerjaanTindakLanjut.$inferInsert
