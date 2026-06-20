import { useEffect, useMemo, useState, type FormEvent } from "react"
import { toast } from "sonner"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ArrowLeft,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react"
import {
  adminLogout,
  createUser,
  deleteUser,
  getCurrentAdmin,
  getStats,
  getStructure,
  listUsers,
  loadCurrentAdmin,
  updateUser,
  type AdminPml,
  type AdminStats,
  type AdminStructure,
  type AdminUser,
  type AdminUserInput,
  type AdminUserPatch,
  type AdminUserRow,
} from "@/lib/admin"
import { fmtNum, pct as fmtPct } from "@/lib/format"
import { StatusBadge } from "@/components/status-badge"
import { Progress } from "@/components/progress"
import { store } from "@/lib/store"

export type AdminView = "admin" | "admin/login"

type Props = {
  onNavigate: (v: "overview" | "petunjuk" | "admin" | "admin/login") => void
}

type FormState = {
  kec: string
  pml: string
  name: string
  target: string
}

const emptyForm: FormState = { kec: "", pml: "", name: "", target: "0" }

export function AdminPage({ onNavigate }: Props) {
  const [admin, setAdmin] = useState<AdminUser | null>(() => getCurrentAdmin())
  const [structure, setStructure] = useState<AdminStructure | null>(null)
  const [users, setUsers] = useState<AdminUserRow[] | null>(null)
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [q, setQ] = useState("")
  const [filterKec, setFilterKec] = useState<string>("all")
  const [filterPml, setFilterPml] = useState<string>("all")

  const [editing, setEditing] = useState<AdminUserRow | null>(null)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<AdminUserRow | null>(null)
  const [logoutPending, setLogoutPending] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([loadCurrentAdmin(), getStructure(), listUsers(), getStats()])
      .then(([me, st, list, s]) => {
        if (cancelled) return
        setAdmin(me)
        setStructure(st)
        setUsers(list)
        setStats(s)
      })
      .catch((err) => {
        if (cancelled) return
        toast.error(
          err instanceof Error ? err.message : "Gagal memuat data admin."
        )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const refresh = async () => {
    setRefreshing(true)
    try {
      const [list, s] = await Promise.all([listUsers(), getStats()])
      setUsers(list)
      setStats(s)
      await store.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memuat ulang.")
    } finally {
      setRefreshing(false)
    }
  }

  const onLogout = async () => {
    setLogoutPending(true)
    try {
      await adminLogout()
      toast.success("Berhasil keluar.")
      onNavigate("admin/login")
    } finally {
      setLogoutPending(false)
    }
  }

  const visible = useMemo(() => {
    if (!users) return []
    const term = q.trim().toLowerCase()
    return users.filter((u) => {
      if (filterKec !== "all" && u.kec !== filterKec) return false
      if (filterPml !== "all" && u.pml !== filterPml) return false
      if (!term) return true
      return (
        u.name.toLowerCase().includes(term) ||
        u.pml.toLowerCase().includes(term) ||
        u.kec.toLowerCase().includes(term)
      )
    })
  }, [users, q, filterKec, filterPml])

  const onSaved = async (kind: "create" | "update", row: AdminUserRow) => {
    if (kind === "create") {
      setUsers((prev) => (prev ? [row, ...prev] : [row]))
    } else {
      setUsers((prev) =>
        prev ? prev.map((u) => (u.id === row.id ? row : u)) : prev
      )
    }
    await store.refresh()
    try {
      const s = await getStats()
      setStats(s)
    } catch {
      /* ignore */
    }
  }

  const onDeleted = async (row: AdminUserRow) => {
    setUsers((prev) => (prev ? prev.filter((u) => u.id !== row.id) : prev))
    await store.refresh()
    try {
      const s = await getStats()
      setStats(s)
    } catch {
      /* ignore */
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background text-sm text-foreground text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" /> Memuat panel admin…
      </div>
    )
  }

  if (!admin) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background text-sm text-foreground text-muted-foreground">
        Sesi tidak ditemukan.
      </div>
    )
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b bg-background px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ShieldCheck className="size-4" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold">
              Admin · SE 2026 Lebong
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              Kelola data petugas (PPL)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {admin.name} · {admin.email}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onNavigate("overview")}
            className="hidden sm:inline-flex"
          >
            <ArrowLeft className="mr-1.5 size-3.5" />
            Dasbor
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onLogout}
            disabled={logoutPending}
          >
            {logoutPending ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <LogOut className="mr-1.5 size-3.5" />
            )}
            Keluar
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight">
              Kelola Petugas
            </h1>
            <p className="text-sm text-muted-foreground">
              Tambah, ubah, atau ganti petugas ketika ada PPL yang diganti di
              tengah periode sensus.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={refresh}
              disabled={refreshing}
            >
              {refreshing ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 size-3.5" />
              )}
              Muat ulang
            </Button>
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-1.5 size-3.5" /> Tambah PPL
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            icon={<Users className="size-4" />}
            label="Total PPL"
            value={fmtNum(stats?.userCount ?? 0)}
            hint="Petugas aktif"
          />
          <StatTile
            icon={<Users className="size-4" />}
            label="Total Target"
            value={fmtNum(stats?.target ?? 0)}
            hint="FASIH, seluruh kabupaten"
            tone="primary"
          />
          <StatTile
            icon={<Users className="size-4" />}
            label="Total Realisasi"
            value={fmtNum(stats?.realised ?? 0)}
            hint={
              stats && stats.target > 0
                ? fmtPct(stats.realised / stats.target) + " tercapai"
                : "—"
            }
            tone="success"
          />
          <StatTile
            icon={<Users className="size-4" />}
            label="Penggantian PPL"
            value={fmtNum(
              (users ?? []).filter((u) => {
                const created = new Date(u.createdAt).getTime()
                const updated = new Date(u.updatedAt).getTime()
                return updated - created > 1000
              }).length
            )}
            hint="PPL yang pernah diperbarui"
            tone="warning"
          />
        </div>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Daftar Petugas (PPL)
                </CardTitle>
                <CardDescription>
                  Menampilkan {fmtNum(visible.length)} dari{" "}
                  {fmtNum(users?.length ?? 0)} PPL.
                </CardDescription>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="relative w-full sm:w-56">
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Cari nama / PML / kecamatan…"
                    className="h-9 w-full sm:h-8"
                  />
                </div>
                <Select value={filterKec} onValueChange={setFilterKec}>
                  <SelectTrigger className="h-9 w-full sm:h-8 sm:w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua kecamatan</SelectItem>
                    {(structure?.kecamatans ?? []).map((k) => (
                      <SelectItem key={k.kec} value={k.kec}>
                        {k.kec}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={filterPml} onValueChange={setFilterPml}>
                  <SelectTrigger className="h-9 w-full sm:h-8 sm:w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua PML</SelectItem>
                    {(structure?.pmls ?? [])
                      .filter((p) => filterKec === "all" || p.kec === filterKec)
                      .map((p) => (
                        <SelectItem key={p.id} value={p.name}>
                          {p.name} · {p.kec}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {visible.length === 0 ? (
              <div className="rounded-md border border-dashed px-3 py-10 text-center text-sm text-muted-foreground">
                Tidak ada PPL yang cocok dengan filter.
              </div>
            ) : (
              <>
                {/* Mobile: stacked cards */}
                <div className="space-y-2 sm:hidden">
                  {visible.map((u) => (
                    <UserCard
                      key={u.id}
                      user={u}
                      onEdit={() => setEditing(u)}
                      onDelete={() => setDeleting(u)}
                    />
                  ))}
                </div>

                {/* Desktop/tablet: table */}
                <div className="hidden overflow-x-auto rounded-md border sm:block">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-xs text-muted-foreground uppercase">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">
                          Nama PPL
                        </th>
                        <th className="px-3 py-2 text-left font-medium">
                          Kecamatan
                        </th>
                        <th className="px-3 py-2 text-left font-medium">PML</th>
                        <th className="px-3 py-2 text-right font-medium">
                          Target
                        </th>
                        <th className="px-3 py-2 text-right font-medium">
                          Realisasi
                        </th>
                        <th className="px-3 py-2 text-left font-medium">
                          Progress
                        </th>
                        <th className="px-3 py-2 text-right font-medium"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((u) => (
                        <tr key={u.id} className="border-t hover:bg-muted/40">
                          <td className="px-3 py-2 font-medium">{u.name}</td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {u.kec}
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {u.pml}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {fmtNum(u.target)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {fmtNum(u.realised)}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <Progress value={u.pct} className="min-w-28" />
                              <StatusBadge pct={u.pct} />
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => setEditing(u)}
                                aria-label="Ubah PPL"
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => setDeleting(u)}
                                aria-label="Hapus PPL"
                                className="text-destructive hover:text-destructive"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </main>

      {creating && structure && (
        <UserFormDialog
          mode="create"
          structure={structure}
          onClose={() => setCreating(false)}
          onSubmit={async (input) => {
            const row = await createUser(input)
            onSaved("create", row)
            setCreating(false)
            toast.success(`PPL "${row.name}" berhasil ditambahkan.`)
          }}
        />
      )}
      {editing && structure && (
        <UserFormDialog
          mode="edit"
          user={editing}
          structure={structure}
          onClose={() => setEditing(null)}
          onSubmit={async (input) => {
            const row = await updateUser(editing.id, input)
            onSaved("update", row)
            setEditing(null)
            toast.success(`Data PPL diperbarui. Log realisasi tetap tersimpan.`)
          }}
        />
      )}
      {deleting && (
        <DeleteConfirmDialog
          user={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            const r = await deleteUser(deleting.id)
            onDeleted(deleting)
            setDeleting(null)
            toast.success(
              r.logsDeleted > 0
                ? `PPL dihapus. ${fmtNum(r.logsDeleted)} catatan log ikut dihapus.`
                : "PPL dihapus."
            )
          }}
        />
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Building blocks                                                            */
/* -------------------------------------------------------------------------- */

function StatTile({
  icon,
  label,
  value,
  hint,
  tone = "default",
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint?: string
  tone?: "default" | "primary" | "success" | "warning"
}) {
  const toneClass: Record<typeof tone, string> = {
    default: "",
    primary: "bg-primary/5 ring-primary/20",
    success:
      "bg-emerald-50 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-900/40",
    warning:
      "bg-amber-50 ring-amber-200 dark:bg-amber-950/30 dark:ring-amber-900/40",
  }
  return (
    <Card className={`gap-2 py-4 ring-1 ring-inset ${toneClass[tone]}`}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 px-4 pb-1">
        <CardTitle className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </CardTitle>
        <div className="text-muted-foreground">{icon}</div>
      </CardHeader>
      <CardContent className="px-4">
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        {hint && (
          <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
        )}
      </CardContent>
    </Card>
  )
}

function UserCard({
  user,
  onEdit,
  onDelete,
}: {
  user: AdminUserRow
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div className="rounded-md border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{user.name}</div>
          <div className="text-[11px] text-muted-foreground">
            {user.kec} · PML {user.pml}
          </div>
        </div>
        <StatusBadge pct={user.pct} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Progress value={user.pct} className="flex-1" />
        <span className="w-14 text-right text-xs font-medium tabular-nums">
          {fmtPct(user.pct)}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>
          {fmtNum(user.realised)} / {fmtNum(user.target)} FASIH
          {user.logCount > 0 && <> · {user.logCount} log</>}
        </span>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onEdit}
            aria-label="Ubah PPL"
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDelete}
            className="text-destructive hover:text-destructive"
            aria-label="Hapus PPL"
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}

type DialogProps =
  | {
      mode: "create"
      user?: undefined
      structure: AdminStructure
      onClose: () => void
      onSubmit: (input: AdminUserInput) => Promise<void>
    }
  | {
      mode: "edit"
      user: AdminUserRow
      structure: AdminStructure
      onClose: () => void
      onSubmit: (input: AdminUserPatch) => Promise<void>
    }

function UserFormDialog(props: DialogProps) {
  const { mode, user, structure, onClose, onSubmit } = props
  const isEdit = mode === "edit"
  const [form, setForm] = useState<FormState>(() =>
    isEdit && user
      ? {
          kec: user.kec,
          pml: user.pml,
          name: user.name,
          target: String(user.target),
        }
      : emptyForm
  )
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const pmlOptions: AdminPml[] = useMemo(
    () => structure.pmls.filter((p) => !form.kec || p.kec === form.kec),
    [structure.pmls, form.kec]
  )

  const replaceNote =
    isEdit && user && (form.name !== user.name || form.kec !== user.kec)

  const handle = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setError(null)

    if (!form.kec) return setError("Pilih kecamatan.")
    if (!form.pml) return setError("Pilih PML.")
    if (!form.name.trim()) return setError("Nama wajib diisi.")
    const target = Number(form.target)
    if (!Number.isFinite(target) || target < 0 || !Number.isInteger(target)) {
      return setError("Target harus bilangan bulat ≥ 0.")
    }

    setSubmitting(true)
    try {
      if (isEdit) {
        const patch: AdminUserPatch = {}
        if (form.kec !== user!.kec) patch.kec = form.kec
        if (form.pml !== user!.pml) patch.pml = form.pml
        if (form.name.trim() !== user!.name) patch.name = form.name.trim()
        if (target !== user!.target) patch.target = target
        if (Object.keys(patch).length === 0) {
          setError("Tidak ada perubahan.")
          setSubmitting(false)
          return
        }
        await onSubmit(patch)
      } else {
        await onSubmit({
          kec: form.kec,
          pml: form.pml,
          name: form.name.trim(),
          target,
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Ubah / Ganti PPL" : "Tambah PPL"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Mengubah nama atau kecamatan akan mengganti identitas petugas, tetapi log realisasi harian tetap tersimpan."
              : "Tambahkan PPL baru. Pastikan nama unik di dalam kecamatan yang sama."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handle} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Kecamatan</Label>
              <Select
                value={form.kec}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, kec: v, pml: "" }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pilih kecamatan…" />
                </SelectTrigger>
                <SelectContent>
                  {structure.kecamatans.map((k) => (
                    <SelectItem key={k.kec} value={k.kec}>
                      {k.kec}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>PML</Label>
              <Select
                value={form.pml}
                onValueChange={(v) => setForm((f) => ({ ...f, pml: v }))}
                disabled={!form.kec}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      form.kec ? "Pilih PML…" : "Pilih kecamatan dulu"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {pmlOptions.length === 0 ? (
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      Tidak ada PML di kecamatan ini.
                    </div>
                  ) : (
                    pmlOptions.map((p) => (
                      <SelectItem key={p.id} value={p.name}>
                        {p.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="user-name">Nama PPL</Label>
            <Input
              id="user-name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Nama lengkap PPL"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="user-target">Target FASIH</Label>
            <Input
              id="user-target"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={form.target}
              onChange={(e) =>
                setForm((f) => ({ ...f, target: e.target.value }))
              }
              required
            />
          </div>

          {replaceNote && (
            <div className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <UserMinus className="mt-0.5 size-3.5 shrink-0" />
              <div>
                <Badge
                  variant="secondary"
                  className="mb-1 rounded-full bg-amber-200/60 text-[10px] text-amber-900 dark:bg-amber-900/50 dark:text-amber-100"
                >
                  Penggantian
                </Badge>
                <p>
                  Log realisasi harian yang sudah tercatat akan otomatis
                  dialihkan ke PPL baru.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              Batal
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />{" "}
                  Menyimpan…
                </>
              ) : isEdit ? (
                "Simpan perubahan"
              ) : (
                "Tambah PPL"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DeleteConfirmDialog({
  user,
  onClose,
  onConfirm,
}: {
  user: AdminUserRow
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Hapus PPL?</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-foreground">{user.name}</span> di{" "}
            {user.kec} · PML {user.pml}.
            {user.logCount > 0 && (
              <>
                {" "}
                <span className="font-medium text-destructive">
                  {fmtNum(user.logCount)} catatan log
                </span>{" "}
                juga akan ikut terhapus.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <div className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={submitting}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={submitting}
            onClick={async () => {
              setSubmitting(true)
              setError(null)
              try {
                await onConfirm()
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : "Gagal menghapus."
                )
              } finally {
                setSubmitting(false)
              }
            }}
          >
            {submitting ? (
              <>
                <Loader2 className="mr-1.5 size-3.5 animate-spin" /> Menghapus…
              </>
            ) : (
              <>
                <Trash2 className="mr-1.5 size-3.5" /> Hapus
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
