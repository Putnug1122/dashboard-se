import { useEffect, useState } from 'react'
import { Header } from '@/components/header'
import { Sidebar } from '@/components/sidebar'
import { OverviewPage } from '@/components/overview-page'
import { KecamatanPage } from '@/components/kecamatan-page'
import { PetunjukPage } from '@/components/petunjuk-page'
import { Toaster } from '@/components/ui/sonner'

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
