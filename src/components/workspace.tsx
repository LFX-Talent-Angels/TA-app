import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useNavigate } from 'react-router'
import { artifacts } from '@/lib/artifacts'

/** What the composer should do next: fill in a draft (keeps focus on typing) or send it outright. */
export interface ComposerRequest {
  text: string
  send: boolean
  /** The node that was in scope when this was requested (a "tell me more" from a node card, say),
   *  or null when the request carries no such context. */
  context?: { nodeId: string; label: string } | null
  /** Bumped on every request so the same text can be requested twice in a row. */
  seq: number
}

interface Workspace {
  /** The canvas on the right: open, closed, or toggled with Ctrl/Cmd + \. */
  canvasOpen: boolean
  /** Opens the canvas. Focuses it (`takeCanvasFocus`) unless `focus` is explicitly false. */
  openCanvas: (opts?: { focus?: boolean }) => void
  toggleCanvas: () => void
  closeCanvas: () => void
  /** Full-bleed canvas, chat collapsed to a rail. Turned off whenever the canvas closes. */
  focusMode: boolean
  setFocusMode: (focus: boolean) => void
  /** Below 1000 px the conversation is a sheet over the canvas; this says whether it is slid in. */
  chatOpen: boolean
  setChatOpen: (open: boolean) => void
  /** The heading over the conversation: its first message. */
  title: string
  setTitle: (title: string) => void
  /** The Taxonomies sheet, opened from the header dot or the profile menu. */
  taxonomiesOpen: boolean
  setTaxonomiesOpen: (open: boolean) => void
  /** Opens the sheet and remembers what to focus when it closes. */
  openTaxonomies: () => void
  taxonomiesReturn: RefObject<HTMLElement | null>
  /** Bumped when a turn finishes so the rail reads the conversation list again. */
  threadsVersion: number
  refreshThreads: () => void
  /** Bumped by New chat so an already-empty conversation clears its composer. */
  newChatVersion: number
  newChat: () => void
  /** The composer's pending fill-in-or-send request; the composer applies it, then calls `composerDone`. */
  composerRequest: ComposerRequest | null
  composerDone: () => void
  requestComposer: (text: string, send?: boolean, context?: { nodeId: string; label: string } | null) => void
  /** Moves keyboard focus into the canvas (its `[data-canvas-root]`), for when it opens without a
   *  click to carry focus there itself (a keyboard shortcut, or a panel opened from chat). */
  takeCanvasFocus: () => void
}

const Ctx = createContext<Workspace | null>(null)

export function useWorkspace(): Workspace {
  const ctx = use(Ctx)
  if (!ctx) throw new Error('useWorkspace needs a WorkspaceProvider')
  return ctx
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [canvasOpen, setCanvasOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [taxonomiesOpen, setTaxonomiesOpen] = useState(false)
  const [threadsVersion, setThreadsVersion] = useState(0)
  const [newChatVersion, setNewChatVersion] = useState(0)
  const [composerRequest, setComposerRequest] = useState<ComposerRequest | null>(null)
  const taxonomiesReturn = useRef<HTMLElement | null>(null)
  const composerSeq = useRef(0)

  const takeCanvasFocus = useCallback(() => {
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-canvas-root]')?.focus())
  }, [])
  const openCanvas = useCallback((opts?: { focus?: boolean }) => {
    setCanvasOpen(true)
    if (opts?.focus === false) return
    setChatOpen(false)
    takeCanvasFocus()
  }, [takeCanvasFocus])
  const toggleCanvas = useCallback(() => {
    setCanvasOpen((open) => {
      const next = !open
      if (next) takeCanvasFocus()
      return next
    })
  }, [takeCanvasFocus])
  const closeCanvas = useCallback(() => {
    setCanvasOpen(false)
    setFocusMode(false)
  }, [])
  const refreshThreads = useCallback(() => setThreadsVersion((v) => v + 1), [])
  const openTaxonomies = useCallback(() => {
    const el = document.activeElement
    // A menu item disappears when it is chosen, so remember the menu's trigger instead.
    const fromMenu = el instanceof HTMLElement && el.closest('[role="menu"]')
    taxonomiesReturn.current = fromMenu
      ? document.querySelector<HTMLElement>('[aria-haspopup="menu"][data-state="open"]')
      : el instanceof HTMLElement ? el : null
    setTaxonomiesOpen(true)
  }, [])
  const newChat = useCallback(() => {
    setNewChatVersion((v) => v + 1)
    setFocusMode(false)
    setChatOpen(true)
    artifacts.reset()
    void navigate('/')
  }, [navigate])
  const requestComposer = useCallback((text: string, send = false, context: { nodeId: string; label: string } | null = null) => {
    // The composer is hidden in focus mode, so leave it before filling the composer.
    setFocusMode(false)
    // A sent request keeps the canvas in view; a prefill needs the composer.
    if (!send) setChatOpen(true)
    setComposerRequest({ text, send, context, seq: ++composerSeq.current })
    // The canvas stays open over Settings and node pages, which have no composer.
    if (!/^\/($|c\/)/.test(window.location.pathname)) void navigate('/')
  }, [navigate])
  const composerDone = useCallback(() => setComposerRequest(null), [])

  useEffect(() => {
    artifacts.hydrate()
  }, [])

  const value = useMemo<Workspace>(
    () => ({
      canvasOpen, openCanvas, toggleCanvas, closeCanvas, focusMode, setFocusMode, chatOpen, setChatOpen, title, setTitle,
      taxonomiesOpen, setTaxonomiesOpen, openTaxonomies, taxonomiesReturn,
      threadsVersion, refreshThreads, newChatVersion, newChat,
      composerRequest, composerDone, requestComposer, takeCanvasFocus,
    }),
    [canvasOpen, openCanvas, toggleCanvas, closeCanvas, focusMode, chatOpen, title, taxonomiesOpen, openTaxonomies, threadsVersion, refreshThreads, newChatVersion, newChat, composerRequest, composerDone, requestComposer, takeCanvasFocus],
  )
  return <Ctx value={value}>{children}</Ctx>
}
