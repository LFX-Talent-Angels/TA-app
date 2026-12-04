import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { PanelRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CommandPalette } from '@/components/command-palette'
import { HealthChip } from '@/components/health-chip'
import { ProfileMenu } from '@/components/profile-menu'
import { TabList } from '@/components/tab-list'
import { TaxonomiesSheet } from '@/components/taxonomies-sheet'
import { ThreadList } from '@/components/thread-list'
import { useWorkspace, WorkspaceProvider } from '@/components/workspace'
import { HealthProvider } from '@/hooks/use-health'

const MIN = 280
const MAX = 900

const bound = (w: number) => Math.max(MIN, Math.min(MAX, Math.min(w, window.innerWidth - 320)))

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 24 24" className="size-6 text-sidebar-primary" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="5" cy="18" r="2" />
        <circle cx="19" cy="6" r="2" fill="currentColor" />
        <path d="M7 18c6 0 3-12 10-12" strokeLinecap="round" strokeDasharray="2 3" />
      </svg>
      <span className="font-heading text-lg font-semibold tracking-tight">Talent Angels</span>
    </div>
  )
}

/** The right-hand canvas: resizable, closable, with a tab strip. Empty until artifacts arrive. */
function CanvasPanel({ panelRef, onClose }: { panelRef: RefObject<HTMLElement | null>; onClose: () => void }) {
  const [width, setWidth] = useState(360)
  const [tab, setTab] = useState('canvas')

  function drag(e: PointerEvent<HTMLDivElement>) {
    e.preventDefault()
    const startX = e.clientX
    const start = width
    const move = (ev: globalThis.PointerEvent) => setWidth(bound(start - (ev.clientX - startX)))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 64 : 24
    if (e.key === 'ArrowLeft') { e.preventDefault(); setWidth((w) => bound(w + step)) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setWidth((w) => bound(w - step)) }
    else if (e.key === 'Home') { e.preventDefault(); setWidth(MIN) }
    else if (e.key === 'End') { e.preventDefault(); setWidth(bound(MAX)) }
  }

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label="Canvas"
      data-testid="canvas"
      className="canvas-panel relative flex shrink-0 flex-col border-l bg-card outline-none"
      style={{ width }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize canvas"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={drag}
        onKeyDown={keys}
        className="absolute inset-y-0 left-0 z-10 w-1.5 -translate-x-1/2 cursor-col-resize touch-none rounded-full hover:bg-primary/40 focus-visible:bg-primary/60"
      />
      <div className="flex items-center gap-1 border-b p-2">
        <div className="min-w-0 flex-1">
          <TabList label="Canvas tabs" idPrefix="canvas" tabs={[['canvas', 'Canvas']]} value={tab} onChange={setTab} />
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close canvas" onClick={onClose}><X aria-hidden /></Button>
      </div>
      <div role="tabpanel" id="canvas-panel-canvas" aria-labelledby="canvas-tab-canvas" tabIndex={0} className="flex-1 overflow-auto p-4 outline-none">
        <p className="text-sm text-muted-foreground">
          Results will open here as tabs. For now they stay inline in the conversation.
        </p>
      </div>
    </aside>
  )
}

function Rail() {
  const { newChat } = useWorkspace()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [filter, setFilter] = useState('')
  const { threadsVersion } = useWorkspace()
  const match = /^\/c\/([^/]+)\/?$/.exec(pathname)
  const current = match ? decodeURIComponent(match[1]) : null

  return (
    <aside aria-label="Rail" className="flex w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
      <div className="px-3 pb-2 pt-4"><Brand /></div>
      <div className="px-3">
        <Button onClick={newChat} className="w-full justify-start" aria-keyshortcuts="Meta+N Control+N">
          ＋ New chat
          <kbd className="ml-auto rounded border border-primary-foreground/30 px-1 text-[10px] font-normal opacity-80">⌘N</kbd>
        </Button>
      </div>
      <div className="px-3 pt-3">
        <label htmlFor="rail-filter" className="sr-only">Filter conversations</label>
        <input
          id="rail-filter"
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter conversations…"
          className="w-full rounded-md border border-sidebar-border bg-sidebar-accent/40 px-2 py-1 text-sm placeholder:text-sidebar-foreground/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring"
        />
      </div>
      <ThreadList
        current={current}
        filter={filter}
        refresh={threadsVersion}
        onOpen={(id) => void navigate(id ? `/c/${encodeURIComponent(id)}` : '/')}
      />
      <div className="flex items-center gap-1 border-t border-sidebar-border p-2">
        <ProfileMenu />
      </div>
    </aside>
  )
}

function Shell() {
  const { canvasOpen, toggleCanvas, closeCanvas, taxonomiesOpen, setTaxonomiesOpen, newChat } = useWorkspace()
  const toggleRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLElement>(null)
  const wasOpen = useRef(canvasOpen)

  // Ctrl/Cmd + \ toggles the canvas; Ctrl/Cmd + N starts a new chat.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      if (e.key === '\\') {
        e.preventDefault()
        toggleCanvas()
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault()
        newChat()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleCanvas, newChat])

  // Focus moves into the canvas when it opens and back to the toggle when it closes.
  useEffect(() => {
    if (wasOpen.current === canvasOpen) return
    wasOpen.current = canvasOpen
    if (canvasOpen) canvasRef.current?.focus()
    else toggleRef.current?.focus()
  }, [canvasOpen])

  return (
    <>
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to main content
      </a>
      <div className="flex h-svh overflow-hidden bg-background text-foreground">
        <Rail />
        <div className="flex min-w-0 flex-1">
          <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
            <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
              <CommandPalette />
              <div className="ml-auto flex min-w-0 items-center gap-2">
                <HealthChip />
                <Button
                  ref={toggleRef}
                  variant="ghost"
                  size="icon"
                  aria-label="Toggle canvas"
                  aria-pressed={canvasOpen}
                  aria-keyshortcuts="Meta+Backslash Control+Backslash"
                  onClick={toggleCanvas}
                >
                  <PanelRight aria-hidden />
                </Button>
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col px-5 py-6">
                <Outlet />
              </div>
            </div>
          </main>
          {canvasOpen && <CanvasPanel panelRef={canvasRef} onClose={closeCanvas} />}
        </div>
      </div>
      <TaxonomiesSheet open={taxonomiesOpen} onOpenChange={setTaxonomiesOpen} />
    </>
  )
}

export function AppShell() {
  return (
    <HealthProvider>
      <WorkspaceProvider>
        <Shell />
      </WorkspaceProvider>
    </HealthProvider>
  )
}
