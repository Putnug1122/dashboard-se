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
