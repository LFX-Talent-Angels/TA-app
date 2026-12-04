import { useEffect, useState } from 'react'
import { Outlet, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { HealthChip } from '@/components/health-chip'
import { ProfileMenu } from '@/components/profile-menu'
import { ThreadList } from '@/components/thread-list'
import { useTheme } from '@/hooks/use-theme'
import { Sun, Moon } from 'lucide-react'

export function AppShell() {
  const { theme, toggle } = useTheme()
  const [canvas, setCanvas] = useState(false)
  const navigate = useNavigate()
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); setCanvas(v => !v) } if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); void navigate('/?q=') } }
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key)
  }, [navigate])
  return <div className="flex min-h-svh bg-background text-foreground">
    <aside aria-label="Conversation rail" className="flex w-64 shrink-0 flex-col border-r bg-sidebar p-3 focus-within:ring-1">
      <Button onClick={() => void navigate('/?q=')} className="w-full">＋ New chat</Button>
      <label className="mt-4 text-xs text-muted-foreground">Filter conversations<input aria-label="Filter conversations" className="mt-1 w-full rounded border bg-background px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-ring" /></label>
      <div className="mt-4 min-h-0 flex-1 overflow-auto"><ThreadList current={null} refresh={0} onOpen={(id) => void navigate(id ? `/c/${id}` : '/?q=')} /></div>
      <div className="mt-3 flex items-center justify-between border-t pt-3"><ProfileMenu /><Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle theme">{theme === 'dark' ? <Sun/> : <Moon/>}</Button></div>
    </aside>
    <div className="flex min-w-0 flex-1"><main id="main" tabIndex={-1} className="min-w-0 flex-1 overflow-auto"><header className="sticky top-0 z-10 flex justify-end border-b bg-background/90 p-3"><HealthChip /></header><div className="mx-auto max-w-4xl px-5 py-8"><Outlet /></div></main>
    {canvas && <aside aria-label="Canvas" className="canvas-panel w-[38%] min-w-72 resize-x overflow-auto border-l p-4"><div className="flex items-center justify-between"><div role="tablist"><button role="tab" aria-selected="true">Canvas</button></div><Button variant="ghost" onClick={() => setCanvas(false)} aria-label="Close canvas">×</Button></div></aside>}</div>
  </div>
}
