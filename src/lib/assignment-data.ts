export type StatusBreakdown = {
  status: string
  count: number
}

export type RegionSummary = {
  regionCode: string
  total: number
  statusBreakdown: StatusBreakdown[]
}

export type RawUser = {
  userId: string
  username: string
  email: string
  roleName: "Pencacah" | "Pengawas" | string
  isPencacah: boolean
  roleSequence: number
  total: number
  regionSummary: RegionSummary[]
}

export type Page = {
  success: boolean
  message: string
  data: {
    content: RawUser[]
    totalElements: number
    page: number
    size: number
    last: boolean
  }
}

export type StatusKey =
  | "open"
  | "submitted"
  | "rejected"
  | "approved"
  | "draft"
  | "revoked"

const STATUS_MAP: Record<string, StatusKey> = {
  OPEN: "open",
  "SUBMITTED BY PENCACAH": "submitted",
  "SUBMITTED BY Pencacah": "submitted",
  "REJECTED BY PENGAWAS": "rejected",
  "REJECTED BY Pengawas": "rejected",
  "REJECTED BY ADMIN KABUPATEN": "rejected",
  "REJECTED BY Admin Kabupaten": "rejected",
  "APPROVED BY PENGAWAS": "approved",
  "APPROVED BY Pengawas": "approved",
  "EDITED BY ADMIN KABUPATEN": "approved",
  "EDITED BY Admin Kabupaten": "approved",
  "COMPLETED BY ADMIN KABUPATEN": "approved",
  "COMPLETED BY Admin Kabupaten": "approved",
  DRAFT: "draft",
  "REVOKED BY PENGAWAS": "revoked",
  "REVOKED BY Pengawas": "revoked",
  "REVOKED BY ADMIN KABUPATEN": "submitted",
  "REVOKED BY Admin Kabupaten": "submitted",
}

export function normalizeStatus(s: string): StatusKey {
  return STATUS_MAP[s] ?? STATUS_MAP[s.toUpperCase()] ?? "open"
}

export function flattenPages(pages: Page[]): RawUser[] {
  const out: RawUser[] = []
  for (const p of pages) {
    for (const u of p.data.content) out.push(u)
  }
  return out
}

export function aggregateStatuses(
  regions: RegionSummary[]
): Record<StatusKey, number> {
  const out: Record<StatusKey, number> = {
    open: 0,
    submitted: 0,
    rejected: 0,
    approved: 0,
    draft: 0,
    revoked: 0,
  }
  for (const r of regions) {
    for (const s of r.statusBreakdown) {
      out[normalizeStatus(s.status)] += s.count
    }
  }
  return out
}
