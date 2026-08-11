import { useEffect, useState } from "react"
import { Header } from "@/components/header"
import { Sidebar } from "@/components/sidebar"
import { OverviewPage } from "@/components/overview-page"
import { KecamatanPage } from "@/components/kecamatan-page"
import { PetunjukPage } from "@/components/petunjuk-page"
import { ProgresFasihPage } from "@/components/progres-fasih-page"
import { AnomaliPage } from "@/components/anomali-page"
import { AnomaliProvinsiPage } from "@/components/anomali-provinsi-page"
import { AnomaliPertanianPage } from "@/components/anomali-pertanian-page"
import { AnomaliKetenagakerjaanPage } from "@/components/anomali-ketenagakerjaan-page"
import { AdminLogin } from "@/components/admin-login"
import { AdminPage } from "@/components/admin-page"
import { Toaster } from "@/components/ui/sonner"
import { loadFromServer, useStore } from "@/lib/store"
import { loadCurrentAdmin } from "@/lib/admin"

type View =
  | "overview"
  | `kec:${string}`
  | "petunjuk"
  | "progres-fasih"
  | "anomali"
  | "anomali-provinsi"
  | "anomali-pertanian"
  | "anomali-ketenagakerjaan"
  | "admin"
  | "admin/login"

function parseHash(): View {
  if (typeof window === "undefined") return "overview"
  const h = window.location.hash.replace(/^#\/?/, "")
  if (!h || h === "overview") return "overview"
  if (h === "petunjuk") return "petunjuk"
  if (h === "progres-fasih" || h === "progres") return "progres-fasih"
  if (h === "anomali" || h === "anomali-data") return "anomali"
  if (h === "anomali-provinsi" || h === "anomali/provinsi")
    return "anomali-provinsi"
  if (h === "anomali-pertanian" || h === "anomali/pertanian")
    return "anomali-pertanian"
  if (h === "anomali-ketenagakerjaan" || h === "anomali/ketenagakerjaan")
    return "anomali-ketenagakerjaan"
  if (h === "admin") return "admin"
  if (h === "admin/login" || h === "admin/login/") return "admin/login"
  if (h.startsWith("kec/"))
    return `kec:${decodeURIComponent(h.slice(4))}` as View
  return "overview"
}

export function App() {
  const [view, setView] = useState<View>(parseHash)
  const logsKey = useStore((s) => s.logs.length)
  void logsKey
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">(
    "loading"
  )
  const [loadError, setLoadError] = useState<string | null>(null)
  const [adminState, setAdminState] = useState<
    "checking" | "in" | "out" | "login"
  >("checking")

  useEffect(() => {
    let cancelled = false
    loadFromServer()
      .then(() => {
        if (!cancelled) setLoadState("ready")
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadState("error")
          setLoadError(err instanceof Error ? err.message : String(err))
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (view !== "admin" && view !== "admin/login") return
    let cancelled = false
    loadCurrentAdmin()
      .then((me) => {
        if (cancelled) return
        setAdminState(me ? "in" : "login")
      })
      .catch(() => {
        if (!cancelled) setAdminState("login")
      })
    return () => {
      cancelled = true
    }
  }, [view])

  useEffect(() => {
    const onHash = () => setView(parseHash())
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])

  const navigate = (v: View) => {
    if (v === "overview") window.location.hash = "#/overview"
    else if (v === "petunjuk") window.location.hash = "#/petunjuk"
    else if (v === "progres-fasih") window.location.hash = "#/progres-fasih"
    else if (v === "anomali") window.location.hash = "#/anomali"
    else if (v === "anomali-provinsi")
      window.location.hash = "#/anomali-provinsi"
    else if (v === "anomali-pertanian")
      window.location.hash = "#/anomali-pertanian"
    else if (v === "anomali-ketenagakerjaan")
      window.location.hash = "#/anomali-ketenagakerjaan"
    else if (v === "admin") window.location.hash = "#/admin"
    else if (v === "admin/login") window.location.hash = "#/admin/login"
    else window.location.hash = `#/kec/${encodeURIComponent(v.slice(4))}`
    setView(v)
  }

  if (loadState === "error") {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background p-6 text-foreground">
        <div className="max-w-md space-y-2 text-center">
          <h1 className="font-heading text-xl font-semibold">
            Gagal memuat data
          </h1>
          <p className="text-sm text-muted-foreground">
            Tidak dapat terhubung ke server. Pastikan API berjalan dan
            DATABASE_URL valid.
          </p>
          <pre className="overflow-auto rounded-md bg-muted p-3 text-left text-xs text-muted-foreground">
            {loadError}
          </pre>
          <button
            className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
            onClick={() => {
              setLoadState("loading")
              setLoadError(null)
              loadFromServer()
                .then(() => setLoadState("ready"))
                .catch((err) => {
                  setLoadState("error")
                  setLoadError(err instanceof Error ? err.message : String(err))
                })
            }}
          >
            Coba lagi
          </button>
        </div>
      </div>
    )
  }

  if (loadState === "loading") {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background text-sm text-foreground text-muted-foreground">
        Memuat data…
      </div>
    )
  }

  if (view === "admin" || view === "admin/login") {
    if (
      view === "admin/login" ||
      adminState === "login" ||
      adminState === "checking"
    ) {
      if (adminState === "checking" && view === "admin") {
        return (
          <div className="flex min-h-svh items-center justify-center bg-background text-sm text-foreground text-muted-foreground">
            Memeriksa sesi…
          </div>
        )
      }
      return (
        <>
          <AdminLogin onNavigate={navigate} />
          <Toaster richColors position="top-right" />
        </>
      )
    }
    return (
      <>
        <AdminPage onNavigate={navigate} />
        <Toaster richColors position="top-right" />
      </>
    )
  }

  return (
    <div className="flex min-h-svh bg-background text-foreground">
      <Sidebar current={view} onNavigate={navigate} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header current={view} onNavigate={navigate} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          {view === "overview" && <OverviewPage onNavigate={navigate} />}
          {view === "petunjuk" && <PetunjukPage />}
          {view === "progres-fasih" && <ProgresFasihPage />}
          {view === "anomali" && <AnomaliPage />}
          {view === "anomali-provinsi" && <AnomaliProvinsiPage />}
          {view === "anomali-pertanian" && <AnomaliPertanianPage />}
          {view === "anomali-ketenagakerjaan" && <AnomaliKetenagakerjaanPage />}
          {view.startsWith("kec:") && (
            <KecamatanPage kecName={view.slice(4)} onNavigate={navigate} />
          )}
        </main>
      </div>
      <Toaster richColors position="top-right" />
    </div>
  )
}

export default App
