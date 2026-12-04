import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useNavigate } from 'react-router'

interface Workspace {
  /** The canvas on the right: open, closed, or toggled with Ctrl/Cmd + \. */
  canvasOpen: boolean
  toggleCanvas: () => void
  closeCanvas: () => void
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
  const [taxonomiesOpen, setTaxonomiesOpen] = useState(false)
  const [threadsVersion, setThreadsVersion] = useState(0)
  const [newChatVersion, setNewChatVersion] = useState(0)
  const taxonomiesReturn = useRef<HTMLElement | null>(null)

  const toggleCanvas = useCallback(() => setCanvasOpen((open) => !open), [])
  const closeCanvas = useCallback(() => setCanvasOpen(false), [])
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
    void navigate('/')
  }, [navigate])

  const value = useMemo<Workspace>(
    () => ({ canvasOpen, toggleCanvas, closeCanvas, taxonomiesOpen, setTaxonomiesOpen, openTaxonomies, taxonomiesReturn, threadsVersion, refreshThreads, newChatVersion, newChat }),
    [canvasOpen, toggleCanvas, closeCanvas, taxonomiesOpen, openTaxonomies, threadsVersion, refreshThreads, newChatVersion, newChat],
  )
  return <Ctx value={value}>{children}</Ctx>
}
