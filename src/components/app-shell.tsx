import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { Maximize2, MessageSquare, Minimize2, Moon, PanelLeft, PanelRight, Plus, Sun, X } from 'lucide-react'
import { useSettings } from '@/api/settings'
import { ArtifactPanel } from '@/components/artifacts/artifact-panel'
import { Button } from '@/components/ui/button'
import { CommandPalette } from '@/components/command-palette'
import { ServiceBanner } from '@/components/service-banner'
import { HealthChip } from '@/components/health-chip'
import { ProfileMenu } from '@/components/profile-menu'
import { TaxonomiesSheet } from '@/components/taxonomies-sheet'
import { ThreadList } from '@/components/thread-list'
import { useWorkspace, WorkspaceProvider } from '@/components/workspace'
import { HealthProvider } from '@/hooks/use-health'
import { useTheme } from '@/hooks/use-theme'
import { cn, RAIL_ITEM } from '@/lib/utils'

const RAIL_KEY = 'ta.rail'

function railShownAtStart() {
  try {
    return localStorage.getItem(RAIL_KEY) !== 'hidden'
  } catch {
    return true
  }
}

const MIN = 280
const MAX = 1600

const bound = (w: number) => Math.max(MIN, Math.min(MAX, Math.min(w, window.innerWidth - 376)))

/** The canvas takes what the rail and a 340 or 380 px conversation leave. */
const initialWidth = () => bound(window.innerWidth - (window.innerWidth >= 1280 ? 208 + 380 : 56 + 340))

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-1.5 pb-3 pt-1 max-xl:justify-center">
      <svg viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="9" ry="3.4" />
        <ellipse cx="12" cy="12" rx="3.4" ry="9" opacity=".55" />
        <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      </svg>
      <span className="font-semibold tracking-tight max-xl:sr-only">Talent Angels</span>
    </div>
  )
}

/** The right-hand canvas: resizable, closable, and focusable (full-bleed, chat collapsed to a
 *  rail). Renders whatever artifact tabs are open. */
function CanvasPanel({ panelRef, onClose }: { panelRef: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { focusMode, setFocusMode, setChatOpen } = useWorkspace()
  const [width, setWidth] = useState(initialWidth)
  const focusToggleRef = useRef<HTMLButtonElement>(null)
  const wasFocusMode = useRef(focusMode)

  // Esc exits focus mode.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (focusMode && e.key === 'Escape' && !document.querySelector('[role=dialog]')) {
        e.preventDefault()
        e.stopPropagation()
        setFocusMode(false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [focusMode, setFocusMode])

  // Focus moves into the canvas on entering focus mode and back to the toggle on leaving it.
  useEffect(() => {
    if (wasFocusMode.current === focusMode) return
    wasFocusMode.current = focusMode
    if (focusMode) panelRef.current?.focus()
    else focusToggleRef.current?.focus()
  }, [focusMode, panelRef])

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
      data-focus-mode={focusMode ? '' : undefined}
      className={cn(
        'canvas-panel relative flex min-w-0 flex-col border-l bg-card outline-none',
        focusMode ? 'flex-1' : 'shrink max-[1000px]:w-auto! max-[1000px]:flex-1 max-[1000px]:border-l-0',
      )}
      style={focusMode ? undefined : { width }}
    >
      {!focusMode && (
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
          className="absolute inset-y-0 left-0 z-10 w-1.5 -translate-x-1/2 cursor-col-resize touch-none hover:bg-foreground/20 focus-visible:bg-foreground/40 max-[1000px]:hidden"
        />
      )}
      <ArtifactPanel
        start={!focusMode && (
          <Button
            variant="ghost"
            size="sm"
            data-chat-toggle
            className="self-center text-muted-foreground min-[1000px]:hidden"
            onClick={() => {
              setChatOpen(true)
              requestAnimationFrame(() => document.getElementById('ask')?.focus())
            }}
          >
            <MessageSquare aria-hidden /> Chat
          </Button>
        )}
        end={
          <div className="flex items-center gap-1">
            <Button
              ref={focusToggleRef}
              variant="ghost"
              size="icon-sm"
              aria-label={focusMode ? 'Exit focus mode' : 'Focus mode'}
              aria-pressed={focusMode}
              onClick={() => setFocusMode(!focusMode)}
            >
              {focusMode ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Close canvas" onClick={onClose}><X aria-hidden /></Button>
          </div>
        }
      />
    </aside>
  )
}

function Rail({ hidden }: { hidden: boolean }) {
  const { newChat, setChatOpen } = useWorkspace()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [filter, setFilter] = useState('')
  const { threadsVersion } = useWorkspace()
  const match = /^\/c\/([^/]+)\/?$/.exec(pathname)
  const current = match ? decodeURIComponent(match[1]) : null

  return (
    <aside aria-label="Rail" hidden={hidden} className="flex w-14 shrink-0 flex-col gap-0.5 border-r px-2 py-3 xl:w-52">
      <Brand />
      <button type="button" onClick={newChat} className={RAIL_ITEM} title="New chat (⌘N)" aria-keyshortcuts="Meta+N Control+N">
        <Plus className="size-4 shrink-0" aria-hidden />
        <span className="max-xl:sr-only">New chat</span>
      </button>
      <CommandPalette />
      <div className="px-0.5 pt-2 max-xl:hidden">
        <label htmlFor="rail-filter" className="sr-only">Filter conversations</label>
        <input
          id="rail-filter"
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter conversations"
          className="w-full rounded-md border bg-card px-2 py-1 text-[13px] placeholder:text-muted-foreground"
        />
      </div>
      <ThreadList
        current={current}
        filter={filter}
        refresh={threadsVersion}
        onOpen={(id) => {
          setChatOpen(true)
          void navigate(id ? `/c/${encodeURIComponent(id)}` : '/')
        }}
      />
      <ProfileMenu />
    </aside>
  )
}

function Shell() {
  const { canvasOpen, toggleCanvas, closeCanvas, focusMode, taxonomiesOpen, setTaxonomiesOpen, newChat, chatOpen, setChatOpen, title } = useWorkspace()
  const { pathname } = useLocation()
  const onChat = /^\/($|c\/)/.test(pathname)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLElement>(null)
  const opener = useRef<Element | null>(null)
  const wasOpen = useRef(canvasOpen)
  const { theme, toggle: toggleTheme } = useTheme()
  const { mock } = useSettings()
  const [railOpen, setRailOpen] = useState(railShownAtStart)

  function toggleRail() {
    setRailOpen(!railOpen)
    try {
      localStorage.setItem(RAIL_KEY, railOpen ? 'hidden' : 'shown')
    } catch {
      /* not persisted */
    }
  }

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

  // Settings, memory and node pages live in the conversation column, so slide it in for them.
  useEffect(() => {
    if (!onChat) setChatOpen(true)
  }, [onChat, pathname, setChatOpen])

  function closeSheet() {
    setChatOpen(false)
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-chat-toggle]')?.focus())
  }

  // Closing the canvas gives focus back to what had it when the canvas opened.
  useEffect(() => {
    if (wasOpen.current === canvasOpen) return
    wasOpen.current = canvasOpen
    if (canvasOpen) opener.current = document.activeElement
    else if (opener.current instanceof HTMLElement && opener.current.isConnected && opener.current !== document.body) opener.current.focus()
    else toggleRef.current?.focus()
  }, [canvasOpen])

  return (
    <>
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to main content
      </a>
      <div className="flex h-svh overflow-hidden bg-background text-foreground">
        {/* Hidden, not unmounted: the rail owns the search shortcut. */}
        <Rail hidden={!railOpen} />
        <div className="relative flex min-w-0 flex-1">
          <main
            id="main"
            tabIndex={-1}
            hidden={focusMode}
            inert={focusMode || undefined}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.defaultPrevented && canvasOpen && matchMedia('(width < 1000px)').matches) closeSheet()
            }}
            className={cn(
              'flex min-w-80 flex-1 flex-col bg-background outline-none',
              canvasOpen && 'max-[1000px]:absolute max-[1000px]:inset-y-0 max-[1000px]:left-0 max-[1000px]:z-30 max-[1000px]:w-[min(380px,calc(100%-1rem))] max-[1000px]:min-w-0 max-[1000px]:border-r max-[1000px]:duration-200',
              // Visibility transitions only on the way out, so the composer can take focus as the sheet opens.
              canvasOpen && (chatOpen
                ? 'max-[1000px]:shadow-pop max-[1000px]:transition-[translate]'
                : 'max-[1000px]:invisible max-[1000px]:-translate-x-[calc(100%+4rem)] max-[1000px]:transition-[translate,visibility]'),
            )}
          >
            <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
              <Button variant="ghost" size="icon-sm" aria-label="Toggle sidebar" title={railOpen ? 'Hide sidebar' : 'Show sidebar'} aria-pressed={railOpen} onClick={toggleRail}>
                <PanelLeft aria-hidden />
              </Button>
              <p className="min-w-0 flex-1 truncate font-semibold">{onChat ? title || 'New chat' : ''}</p>
              {mock && (
                <Link to="/settings" className="shrink-0 rounded border border-foreground/40 px-1.5 py-0.5 text-xs font-medium" title="Answers are recorded examples, not real. Change this in Settings.">
                  Sample data
                </Link>
              )}
              <HealthChip />
              <Button variant="ghost" size="icon-sm" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={toggleTheme}>
                {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
              </Button>
              <Button
                ref={toggleRef}
                variant="ghost"
                size="icon-sm"
                aria-label="Toggle canvas"
                aria-pressed={canvasOpen}
                aria-keyshortcuts="Meta+Backslash Control+Backslash"
                onClick={toggleCanvas}
                className={cn(canvasOpen && 'max-[1000px]:hidden')}
              >
                <PanelRight aria-hidden />
              </Button>
              {canvasOpen && (
                <Button variant="ghost" size="icon-sm" className="min-[1000px]:hidden" aria-label="Close chat" onClick={closeSheet}>
                  <X aria-hidden />
                </Button>
              )}
            </header>
            <ServiceBanner />
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className={cn('mx-auto flex min-h-full w-full max-w-3xl flex-col px-5', onChat ? 'pt-5' : 'py-6')}>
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
