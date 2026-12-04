import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { AppShell } from '@/components/app-shell'
import { ProfileGate } from '@/components/profile-gate'
import { MemoryPage } from '@/pages/memory'
import { Home } from '@/pages/home'
import { NodePage } from '@/pages/node'
import { Settings } from '@/pages/settings'
const Chat = lazy(() => import('@/pages/chat').then((m) => ({ default: m.Chat })))
function Legacy() {
  const { pathname, search } = useLocation()
  const params = new URLSearchParams(search)
  const q = pathname === '/map' ? `/map ${params.get('start') ?? ''}` : pathname === '/path' ? `path from ${params.get('from') ?? ''} to ${params.get('to') ?? ''}` : pathname === '/next' ? `/successors ${params.get('skill') ?? ''}` : pathname === '/search' ? params.get('q') ?? '' : pathname === '/market' ? '/discover' : '/tag'
  return <Navigate replace to={`/?q=${encodeURIComponent(q.trim())}`} />
}
export default function App() {
  return <BrowserRouter><ProfileGate><Routes><Route element={<AppShell />}><Route index element={<><Home /><Chat /></>} /><Route path="c/:sessionId" element={<Chat />} /><Route path="settings" element={<Settings />} /><Route path="memory" element={<MemoryPage />} /><Route path="node/:id" element={<NodePage />} /><Route path="map" element={<Legacy />} /><Route path="path" element={<Legacy />} /><Route path="next" element={<Legacy />} /><Route path="market" element={<Legacy />} /><Route path="tagging" element={<Legacy />} /><Route path="search" element={<Legacy />} /><Route path="*" element={<Suspense fallback={<p>Loading…</p>}><Chat /></Suspense>} /></Route></Routes></ProfileGate></BrowserRouter>
}
