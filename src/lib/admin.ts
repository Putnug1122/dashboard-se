export type AdminUser = {
  id: string
  email: string
  name: string
}

export type AdminUserRow = {
  id: string
  kec: string
  pml: string
  name: string
  target: number
  realised: number
  logCount: number
  pct: number
  createdAt: string
  updatedAt: string
}

export type AdminKecamatan = { kec: string; target: number }
export type AdminPml = { id: string; kec: string; name: string; target: number }

export type AdminStructure = {
  kecamatans: AdminKecamatan[]
  pmls: AdminPml[]
}

export type AdminStats = {
  userCount: number
  target: number
  realised: number
}

export type AdminUserInput = {
  kec: string
  pml: string
  name: string
  target: number
}

export type AdminUserPatch = Partial<AdminUserInput>

const listeners = new Set<() => void>()

let currentAdmin: AdminUser | null = null
let meInflight: Promise<AdminUser | null> | null = null

function emit() {
  for (const l of listeners) l()
}

function apiBase(): string {
  const base = import.meta.env.VITE_API_BASE_URL ?? ""
  return base ? base.replace(/\/$/, "") : ""
}

async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = apiBase() + path
  const res = await fetch(url, {
    ...init,
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  })
  if (!res.ok) {
    let message = `Permintaan gagal (${res.status})`
    try {
      const body = (await res.json()) as { error?: unknown }
      if (typeof body?.error === "string") message = body.error
    } catch {
      /* ignore */
    }
    const err = new Error(message)
    ;(err as Error & { status?: number }).status = res.status
    throw err
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export function getCurrentAdmin(): AdminUser | null {
  return currentAdmin
}

export function subscribeAdmin(l: () => void): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Fetch the current admin (if any). Cached so we only call /auth/me once per session. */
export async function loadCurrentAdmin(): Promise<AdminUser | null> {
  if (currentAdmin) return currentAdmin
  if (meInflight) return meInflight
  meInflight = (async () => {
    try {
      const r = await adminFetch<{ admin: AdminUser }>("/api/auth/me")
      currentAdmin = r.admin
      emit()
      return currentAdmin
    } catch {
      currentAdmin = null
      return null
    } finally {
      meInflight = null
    }
  })()
  return meInflight
}

export async function adminLogin(
  email: string,
  password: string
): Promise<AdminUser> {
  const r = await adminFetch<{ admin: AdminUser }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  })
  currentAdmin = r.admin
  emit()
  return currentAdmin
}

export async function adminLogout(): Promise<void> {
  try {
    await adminFetch<void>("/api/auth/logout", { method: "POST" })
  } catch {
    /* ignore */
  }
  currentAdmin = null
  emit()
}

export function listUsers(
  filters: { q?: string; kec?: string; pml?: string } = {}
) {
  const qs = new URLSearchParams()
  if (filters.q) qs.set("q", filters.q)
  if (filters.kec) qs.set("kec", filters.kec)
  if (filters.pml) qs.set("pml", filters.pml)
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return adminFetch<AdminUserRow[]>(`/api/admin/users${suffix}`)
}

export function getStructure() {
  return adminFetch<AdminStructure>("/api/admin/structure")
}

export function getStats() {
  return adminFetch<AdminStats>("/api/admin/stats")
}

export function createUser(input: AdminUserInput) {
  return adminFetch<AdminUserRow>("/api/admin/users", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export function updateUser(id: string, patch: AdminUserPatch) {
  return adminFetch<AdminUserRow>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(patch),
    }
  )
}

export function deleteUser(id: string) {
  return adminFetch<{ id: string; logsDeleted: number }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  )
}
