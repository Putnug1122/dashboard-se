import { useEffect, useState } from 'react'
import { Header } from '@/components/header'
import { Sidebar } from '@/components/sidebar'
import { OverviewPage } from '@/components/overview-page'
import { KecamatanPage } from '@/components/kecamatan-page'
import { PetunjukPage } from '@/components/petunjuk-page'
import { Toaster } from '@/components/ui/sonner'
import { loadFromServer, useStore } from '@/lib/store'

type View = 'overview' | `kec:${string}` | 'petunjuk'

function parseHash(): View {
  if (typeof window === 'undefined') return 'overview'
  const h = window.location.hash.replace(/^#\/?/, '')
  if (!h || h === 'overview') return 'overview'
  if (h === 'petunjuk') return 'petunjuk'
  if (h.startsWith('kec/')) return `kec:${decodeURIComponent(h.slice(4))}` as View
  return 'overview'
}

export function App() {
  const [view, setView] = useState<View>(parseHash)
  const logsKey = useStore((s) => s.logs.length)
  void logsKey
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadFromServer()
      .then(() => {
        if (!cancelled) setLoadState('ready')
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadState('error')
          setLoadError(err instanceof Error ? err.message : String(err))
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onHash = () => setView(parseHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const navigate = (v: View) => {
    if (v === 'overview') window.location.hash = '#/overview'
    else if (v === 'petunjuk') window.location.hash = '#/petunjuk'
    else window.location.hash = `#/kec/${encodeURIComponent(v.slice(4))}`
    setView(v)
  }

  if (loadState === 'error') {
    return (
      <div className="bg-background text-foreground flex min-h-svh items-center justify-center p-6">
        <div className="max-w-md space-y-2 text-center">
          <h1 className="font-heading text-xl font-semibold">Gagal memuat data</h1>
          <p className="text-muted-foreground text-sm">
            Tidak dapat terhubung ke server. Pastikan API berjalan dan DATABASE_URL
            valid.
          </p>
          <pre className="bg-muted text-muted-foreground overflow-auto rounded-md p-3 text-left text-xs">
            {loadError}
          </pre>
          <button
            className="bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-sm"
            onClick={() => {
              setLoadState('loading')
              setLoadError(null)
              loadFromServer()
                .then(() => setLoadState('ready'))
                .catch((err) => {
                  setLoadState('error')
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

  if (loadState === 'loading') {
    return (
      <div className="bg-background text-foreground flex min-h-svh items-center justify-center text-sm text-muted-foreground">
        Memuat data…
      </div>
    )
  }

  return (
    <div className="bg-background text-foreground flex min-h-svh">
      <Sidebar current={view} onNavigate={navigate} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header current={view} onNavigate={navigate} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          {view === 'overview' && <OverviewPage onNavigate={navigate} />}
          {view === 'petunjuk' && <PetunjukPage />}
          {view.startsWith('kec:') && (
            <KecamatanPage kecName={view.slice(4)} onNavigate={navigate} />
          )}
        </main>
      </div>
      <Toaster richColors position="top-right" />
    </div>
  )
}

export default App
