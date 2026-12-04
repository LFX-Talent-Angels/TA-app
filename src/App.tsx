import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from '@/components/app-shell'
import { ProfileGate } from '@/components/profile-gate'
import { MemoryPage } from '@/pages/memory'
import { features } from '@/features'
import { Home } from '@/pages/home'
import { NodePage } from '@/pages/node'
import { Placeholder } from '@/pages/placeholder'
import { Search } from '@/pages/search'
import { TaggingPage } from '@/pages/tagging'
import { Settings } from '@/pages/settings'

// The graph screens are lazy so Cytoscape stays out of the main bundle.
const Chat = lazy(() => import('@/pages/chat').then((m) => ({ default: m.Chat })))
const MapPage = lazy(() => import('@/pages/map').then((m) => ({ default: m.MapPage })))
const NextPage = lazy(() => import('@/pages/next').then((m) => ({ default: m.NextPage })))
const MarketPage = lazy(() => import('@/pages/market').then((m) => ({ default: m.MarketPage })))
const PathPage = lazy(() => import('@/pages/path').then((m) => ({ default: m.PathPage })))

const screens: Record<string, React.ReactNode> = {
  '/chat': <Chat />, '/search': <Search />, '/map': <MapPage />, '/next': <NextPage />, '/path': <PathPage />, '/market': <MarketPage />, '/tagging': <TaggingPage />, '/settings': <Settings />,
}

export default function App() {
  return (
    <BrowserRouter>
      <ProfileGate>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          {features.map((f) => (
            <Route key={f.path} path={f.path} element={<Suspense fallback={<p role="status" className="text-muted-foreground">Loading{'\u2026'}</p>}>{screens[f.path] ?? <Placeholder feature={f} />}</Suspense>} />
          ))}
          <Route path="/memory" element={<MemoryPage />} />
          <Route path="/node/:id" element={<NodePage />} />
          <Route path="*" element={<p className="text-muted-foreground">No screen lives at this address. Use the menu to pick one.</p>} />
        </Route>
      </Routes>
      </ProfileGate>
    </BrowserRouter>
  )
}
