import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { AppShell } from '@/components/app-shell'
import { ProfileGate } from '@/components/profile-gate'
import { MemoryPage } from '@/pages/memory'
import { NodePage } from '@/pages/node'
import { Settings } from '@/pages/settings'
import { legacyTarget } from '@/lib/redirects'

// Chat pulls in the graph views, so it stays out of the main bundle.
const Chat = lazy(() => import('@/pages/chat').then((m) => ({ default: m.Chat })))

/** A removed page: land in a new chat with the equivalent request already in the composer. */
function Legacy() {
  const { pathname, search } = useLocation()
  const target = legacyTarget(pathname, new URLSearchParams(search))
  return <Navigate replace to={`/?q=${encodeURIComponent(target)}`} />
}

export default function App() {
  return (
    <BrowserRouter>
      <ProfileGate>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="settings" element={<Settings />} />
            <Route path="memory" element={<MemoryPage />} />
            <Route path="node/:id" element={<NodePage />} />
            <Route path="map" element={<Legacy />} />
            <Route path="path" element={<Legacy />} />
            <Route path="next" element={<Legacy />} />
            <Route path="market" element={<Legacy />} />
            <Route path="tagging" element={<Legacy />} />
            <Route path="search" element={<Legacy />} />
            {/* `/` and `/c/:sessionId` share this route, so a first turn updates the URL without remounting. */}
            <Route path="*" element={<Suspense fallback={<p role="status" className="text-muted-foreground">Loading{'\u2026'}</p>}><Chat /></Suspense>} />
          </Route>
        </Routes>
      </ProfileGate>
    </BrowserRouter>
  )
}
