import { lazy, Suspense, useEffect } from 'react'
import { syncUrl, useApp, type Tab } from './state/store'
import { ConfigBar } from './ui/ConfigBar'
import { Materials } from './ui/Materials'

// The 3D views are loaded lazily; the service worker precaches the chunks for offline use.
const ModelView = lazy(() => import('./ui/ModelView').then((m) => ({ default: m.ModelView })))
const BuildView = lazy(() => import('./ui/BuildView').then((m) => ({ default: m.BuildView })))

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'materials', label: 'Materials', icon: 'M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01' },
  { id: 'model', label: 'Model', icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5' },
  { id: 'build', label: 'Build', icon: 'M4 6l2 2 3-3M4 14l2 2 3-3M12 7h8M12 15h8' },
]

export function App() {
  const tab = useApp((s) => s.tab)
  const setTab = useApp((s) => s.setTab)
  const cfg = useApp((s) => s.cfg)
  useEffect(() => { syncUrl({ cfg, tab }) }, [cfg, tab])
  return (
    <div className="app">
      <ConfigBar />
      <main className="view" id="main">
        <Suspense fallback={<p style={{ padding: 20 }}>Loading the 3D view…</p>}>
          {tab === 'materials' && <Materials />}
          {tab === 'model' && <ModelView />}
          {tab === 'build' && <BuildView />}
        </Suspense>
      </main>
      <nav className="tabbar" role="tablist" aria-label="Views">
        {TABS.map((t) => (
          <button key={t.id} className="tab" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}><Icon d={t.icon} />{t.label}</button>
        ))}
      </nav>
    </div>
  )
}
