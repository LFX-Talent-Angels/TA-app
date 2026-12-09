import { useSyncExternalStore } from 'react'
import { getProfile } from '@/api/profile'
import type { ChatResponse } from '@/api/types'

/**
 * The things a chat turn can open in the canvas. `map`, `successors`, `predecessors` and `discover` are derived
 * from a turn's capability output (read by both the canvas and the
 * summary card). `path` is also turn-derived, from `pathfind` and/or
 * `roadmap` turns (a path question binds both to the same tab, one slot each: see
 * `Artifact.pathfind` / `Artifact.roadmap`). `node` and `tag` are client-opened: no chat turn
 * carries them. A node card calls the API itself; a tagging tab keeps its project id and unsaved
 * decisions in `context` and reads the rows again. An attached list opens a client-opened
 * `discover` too.
 */
export type ArtifactKind = 'map' | 'successors' | 'predecessors' | 'path' | 'discover' | 'node' | 'tag'

/** One discover run attached to an artifact: its result, the picks that produced it, and (for the
 *  delta banner) the summary from the run before. */
export interface DiscoverRun {
  output: Record<string, unknown>
  picks: string[]
  before?: Record<string, unknown>
}

export interface Artifact {
  id: string
  kind: ArtifactKind
  title: string
  /** The turn this was derived from, or null for a client-opened artifact. */
  turnId: number | null
  /** map | successors | predecessors capability output. Null for path, node, and (after the first run)
   *  for discover, which keeps its data in `discover` instead so re-runs can be told apart. */
  output: Record<string, unknown> | null
  /** map | successors only: extra batches merged in by "Expand", oldest first. */
  expansions: Record<string, unknown>[]
  /** discover only. */
  discover: DiscoverRun | null
  /** path only: the `pathfind` capability's output, when a turn produced one. */
  pathfind: Record<string, unknown> | null
  /** path only: the `roadmap` capability's output, when a turn produced one. A path artifact can
   *  carry both (asking a path question binds both a pathfind and a roadmap turn to the same tab)
   *  or just one. */
  roadmap: Record<string, unknown> | null
  /** path only. Either side may be '' while the user is still choosing. */
  from: string
  to: string
  /** node only. */
  nodeId: string
  /** Free-form, kind-specific (depth/breadth/suites the panel should remember between renders). */
  context: Record<string, unknown>
  createdAt: number
}

export interface State {
  byId: Record<string, Artifact>
  /** Open tabs, in tab-strip order. An id can exist in `byId` without being in `openIds` (closed,
   *  not forgotten): reopening it by id brings its data back instead of starting over. */
  openIds: string[]
  activeId: string | null
}

export interface ArtifactSnapshot {
  open: Artifact[]
  active: Artifact | null
  activeId: string | null
  /** Every artifact, open or closed: what the summary card and deep links look artifacts up in. */
  all: Artifact[]
}

const EMPTY_STATE: State = { byId: {}, openIds: [], activeId: null }

// --- pure helpers (unit-tested directly, no store involved) --------------------------------

/** Trims, lowercases, and collapses internal whitespace, so "  Chef " and "chef" dedupe. */
export const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ')

/** 32-bit FNV-1a, as 8 lowercase hex digits. Short, stable, and good enough to key a seed string. */
export function fnv1a(input: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** Turns any artifact id into a safe HTML id fragment: only [A-Za-z0-9_-], never starting with a
 *  character that is not a letter (some ids are hashes and could start with a digit). */
export function domKey(id: string): string {
  const safe = id.replace(/[^A-Za-z0-9_-]/g, '-')
  return /^[A-Za-z]/.test(safe) ? safe : `a-${safe}`
}

/** A deterministic id for a turn-derived artifact: re-asking the same question updates the same
 *  tab instead of opening a new one. */
export function artifactId(kind: ArtifactKind, seed: string): string {
  return `${kind}:${fnv1a(norm(seed))}`
}

const CAPABILITY_KINDS = new Set<string>(['map', 'successors', 'predecessors', 'roadmap', 'discover', 'pathfind'])

type TurnKind = 'map' | 'successors' | 'predecessors' | 'discover'

/** The skill a walk is about, by name: `x` is whatever was asked, which can be a node id. */
export function walkLabel(output: Record<string, unknown>): string {
  const out = output as { x?: unknown; suites?: Record<string, { start?: { label?: unknown } | null }> }
  const label = Object.values(out.suites ?? {}).find((s) => s.start?.label != null)?.start?.label
  return String(label ?? out.x ?? '')
}

function seedFor(kind: TurnKind, output: Record<string, unknown>): string {
  if (kind === 'map') return String((output as { query?: unknown }).query ?? '')
  if (kind === 'successors' || kind === 'predecessors') return String((output as { x?: unknown }).x ?? '')
  // discover
  const items = (output as { items?: { item: string }[] }).items ?? []
  return items.map((i) => i.item).join('|')
}

function titleFor(kind: TurnKind, output: Record<string, unknown>): string {
  if (kind === 'map') {
    const query = String((output as { query?: unknown }).query ?? '')
    const nodes = ((output as { nodes?: { id?: unknown; label?: unknown }[] }).nodes ?? [])
    const start = nodes.find((n) => n.id === query)
    return `Map: ${start?.label != null ? String(start.label) : query}`
  }
  if (kind === 'successors') return `What comes next: ${walkLabel(output)}`
  if (kind === 'predecessors') return `What comes before: ${walkLabel(output)}`
  const items = (output as { items?: unknown[] }).items ?? []
  return `Market list: ${items.length} ${items.length === 1 ? 'item' : 'items'}`
}

function pathTitle(from: string, to: string): string {
  return `Path: ${from || '\u2026'} to ${to || '\u2026'}`
}

/** `pathfind` and `roadmap` outputs carry their start/target labels per suite rather than at the
 *  top level; the first suite that has them wins. Falls back to the top-level query strings
 *  (`start`/`from`, `target`/`to`) when no suite has labels yet (every suite ambiguous or errored). */
function pathLabels(output: Record<string, unknown>): { from: string; to: string } {
  const suites = Object.values((output as { suites?: Record<string, unknown> }).suites ?? {}) as {
    start?: { label?: unknown } | null
    target?: { label?: unknown } | null
  }[]
  const withLabels = suites.find((s) => s.start?.label != null || s.target?.label != null)
  const top = output as { start?: unknown; from?: unknown; target?: unknown; to?: unknown }
  const from = withLabels?.start?.label != null ? String(withLabels.start.label) : String(top.start ?? top.from ?? '')
  const to = withLabels?.target?.label != null ? String(withLabels.target.label) : String(top.target ?? top.to ?? '')
  return { from, to }
}

/** A path artifact's dedupe id depends on the from/to pair, not the capability: a `pathfind` turn
 *  and a `roadmap` turn for the same two jobs land on the same tab, one slot each. */
function pathId(from: string, to: string): string {
  return `path:${norm(from)}|${norm(to)}`
}

/**
 * The artifact a finished turn opens, or null when its capability has nothing to draw (chat,
 * locate, or a command with no output). Pure: does not touch the store.
 */
export function fromTurn(turnId: number, response: ChatResponse, now = Date.now()): Artifact | null {
  const kind = response.capability
  if (!response.output || !kind || !CAPABILITY_KINDS.has(kind)) return null
  const empty = { output: null, expansions: [], discover: null, pathfind: null, roadmap: null, nodeId: '', context: {}, createdAt: now }
  if (kind === 'pathfind' || kind === 'roadmap') {
    const { from, to } = pathLabels(response.output)
    return {
      id: pathId(from, to), kind: 'path', title: pathTitle(from, to), turnId, from, to,
      ...empty,
      pathfind: kind === 'pathfind' ? response.output : null,
      roadmap: kind === 'roadmap' ? response.output : null,
    }
  }
  const k = kind as TurnKind
  const id = artifactId(k, seedFor(k, response.output))
  const base: Artifact = { id, kind: k, title: titleFor(k, response.output), turnId, from: '', to: '', ...empty, output: response.output }
  if (k === 'discover') return { ...base, output: null, discover: { output: response.output, picks: [] } }
  return base
}

/** Keeps an artifact's identity (its creation time and any batches/runs accumulated client-side)
 *  while taking the new turn's data: the new pathfind/roadmap/discover slot if it has one, else
 *  the one already there (so a pathfind reply does not blank out a roadmap slot filled in earlier
 *  for the same pair, and vice versa). */
function mergeArtifact(oldA: Artifact, newA: Artifact): Artifact {
  return {
    ...newA,
    createdAt: oldA.createdAt,
    // Expansions belong to the graph they were added to.
    expansions: JSON.stringify(oldA.output) === JSON.stringify(newA.output) ? oldA.expansions : [],
    pathfind: newA.pathfind ?? oldA.pathfind,
    roadmap: newA.roadmap ?? oldA.roadmap,
    discover: newA.discover ?? oldA.discover,
  }
}

/**
 * Replays a whole conversation's turns into a fresh `State`: every capability-bearing turn opens
 * or updates its artifact, in order; the last one found is left active. Later turns with the same
 * dedupe id overwrite the earlier one's content but keep its original tab position.
 */
export function deriveAll(turns: readonly { response: ChatResponse }[], now = Date.now()): State {
  const byId: Record<string, Artifact> = {}
  const openIds: string[] = []
  let activeId: string | null = null
  turns.forEach((t, i) => {
    const a = fromTurn(i, t.response, now)
    if (!a) return
    if (!(a.id in byId)) openIds.push(a.id)
    byId[a.id] = byId[a.id] ? mergeArtifact(byId[a.id], a) : a
    activeId = a.id
  })
  return { byId, openIds, activeId }
}

/** The open tabs, in order. Ids in `openIds` with no matching artifact (should not happen) are skipped. */
export function visible(state: State): Artifact[] {
  return state.openIds.flatMap((id) => (state.byId[id] ? [state.byId[id]] : []))
}

/** Looks up an artifact whether or not its tab is open. */
export function byId(state: State, id: string): Artifact | null {
  return state.byId[id] ?? null
}

// --- persistence -----------------------------------------------------------------------------

const KEY = 'ta.artifacts.v1'
type Slice = { byId: Record<string, Artifact>; openIds: string[]; activeId: string | null; clientSeq: number }
type Root = Record<string, Record<string, Slice>>

const sessionKey = (id: string | null) => id ?? '_new'
const profileKey = () => getProfile() ?? 'shared'

function loadRoot(): Root {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Root) : {}
  } catch {
    return {}
  }
}

/** Drops the heaviest field (map/successors Expand batches) so a near-quota write has a chance. */
function shrink(root: Root): Root {
  const out: Root = {}
  for (const [p, sessions] of Object.entries(root)) {
    out[p] = {}
    for (const [s, slice] of Object.entries(sessions)) {
      const byIdOut: Record<string, Artifact> = {}
      for (const [id, a] of Object.entries(slice.byId)) byIdOut[id] = { ...a, expansions: [] }
      out[p][s] = { ...slice, byId: byIdOut }
    }
  }
  return out
}

function saveRoot(root: Root) {
  try {
    localStorage.setItem(KEY, JSON.stringify(root))
  } catch {
    try {
      localStorage.setItem(KEY, JSON.stringify(shrink(root)))
    } catch {
      /* not persisted; still applies for this page view */
    }
  }
}

// --- the store ---------------------------------------------------------------------------------

let hydrated = false
let root: Root = {}
let session: string | null = null
let clientSeq = 0
let state: State = EMPTY_STATE
let snapshot: ArtifactSnapshot = { open: [], active: null, activeId: null, all: [] }
const listeners = new Set<() => void>()

function rebuildSnapshot() {
  const open = visible(state)
  snapshot = { open, active: state.activeId ? byId(state, state.activeId) : null, activeId: state.activeId, all: Object.values(state.byId) }
}

/** Loads what was saved last time, once. Nothing is written to localStorage before this runs (so
 *  a cold import never clobbers a previous page's data). Idempotent and safe to call from
 *  anywhere that is about to read or write the store. */
function ensureHydrated() {
  if (hydrated) return
  root = loadRoot()
  hydrated = true
}

function persistSlice() {
  if (!hydrated) return
  const p = profileKey()
  root = { ...root, [p]: { ...root[p], [sessionKey(session)]: { byId: state.byId, openIds: state.openIds, activeId: state.activeId, clientSeq } } }
  saveRoot(root)
}

function setState(next: State) {
  state = next
  rebuildSnapshot()
  persistSlice()
  listeners.forEach((l) => l())
}

function patchArtifact(id: string, patch: Partial<Artifact>): State {
  const cur = state.byId[id]
  if (!cur) return state
  return { ...state, byId: { ...state.byId, [id]: { ...cur, ...patch } } }
}

/** Opens (or reuses) an id, making it the active tab. */
function openId(s: State, id: string): State {
  const openIds = s.openIds.includes(id) ? s.openIds : [...s.openIds, id]
  return { ...s, openIds, activeId: id }
}

export const artifacts = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  getSnapshot(): ArtifactSnapshot {
    return snapshot
  },

  /** Loads what was saved last time. Call once, before anything else: nothing is written to
   *  localStorage before this runs (so a cold import never clobbers a previous page's data). */
  hydrate(): void {
    ensureHydrated()
  },

  /**
   * Switches to a conversation. With `turns` (the session's recorded chat turns), the capability
   * artifacts are rebuilt from server truth; any client-opened artifacts (node) persisted for
   * this session are then merged back in, since turns carry no record of those. Without `turns`,
   * whatever was last persisted for this session is restored as-is (or nothing, if there is
   * none). `sessionId` is null for a new, unsaved chat.
   *
   * Moving from an unsaved chat (`session === null`) to a real one carries that chat's
   * client-opened artifacts across: the first turn creates the session after the person has
   * already been looking at (and maybe opening tabs in) an unsaved conversation, and those tabs
   * should not vanish just because the conversation now has an id. The `_new` bucket is then
   * deleted so a later new chat does not inherit it.
   */
  bindSession(sessionId: string | null, turns?: readonly { response: ChatResponse }[]): void {
    ensureHydrated()
    const carryOver = session === null && sessionId !== null
    session = sessionId
    const p = profileKey()
    const newBucket = carryOver ? root[p]?.[sessionKey(null)] : undefined
    if (carryOver && newBucket) {
      const sessions = { ...root[p] }
      delete sessions[sessionKey(null)]
      root = { ...root, [p]: sessions }
      saveRoot(root)
    }
    const saved = root[p]?.[sessionKey(sessionId)]
    const carriedSource = carryOver ? newBucket : undefined
    clientSeq = saved?.clientSeq ?? carriedSource?.clientSeq ?? 0
    if (turns) {
      const fresh = deriveAll(turns)
      const source = carriedSource ?? saved
      const client = source ? Object.values(source.byId).filter((a) => a.turnId === null) : []
      const byIdOut = { ...fresh.byId }
      // Server turns say what exists; what was saved here says what was closed, expanded or re-run.
      for (const [id, a] of Object.entries(byIdOut)) {
        const old = source?.byId[id]
        if (old) byIdOut[id] = { ...mergeArtifact(old, a), discover: old.discover?.before ? old.discover : a.discover }
      }
      const openIds = fresh.openIds.filter((id) => !source?.byId[id] || source.openIds.includes(id))
      for (const a of client) {
        if (byIdOut[a.id]) continue
        byIdOut[a.id] = a
        if (source!.openIds.includes(a.id)) openIds.push(a.id)
      }
      const activeId = [saved?.activeId, fresh.activeId, openIds.at(-1)].find((x) => x != null && openIds.includes(x)) ?? null
      setState({ byId: byIdOut, openIds, activeId })
      return
    }
    if (carriedSource) {
      // The common case: `saved` does not exist yet (sessionId is the server-generated id of a
      // conversation that, until this call, had no turns at all). If it somehow does, the carried
      // client artifacts are merged into it rather than discarding its data.
      const client = Object.values(carriedSource.byId).filter((a) => a.turnId === null)
      const byIdOut = { ...(saved?.byId ?? {}) }
      const openIds = [...(saved?.openIds ?? [])]
      for (const a of client) {
        if (byIdOut[a.id]) continue
        byIdOut[a.id] = a
        if (carriedSource.openIds.includes(a.id)) openIds.push(a.id)
      }
      setState({ byId: byIdOut, openIds, activeId: saved?.activeId ?? carriedSource.activeId })
      return
    }
    setState(saved ? { byId: saved.byId, openIds: saved.openIds, activeId: saved.activeId } : EMPTY_STATE)
  },

  /** Opens or updates the artifact for a finished turn. Returns null (and leaves the store
   *  untouched) when the turn has nothing artifact-worthy. */
  addFromTurn(turnId: number, response: ChatResponse): Artifact | null {
    ensureHydrated()
    const a = fromTurn(turnId, response)
    if (!a) return null
    const merged = state.byId[a.id] ? mergeArtifact(state.byId[a.id], a) : a
    setState(openId({ ...state, byId: { ...state.byId, [a.id]: merged } }, a.id))
    return merged
  },

  /** Opens a node card: the one artifact no chat turn produces. Dedupes on the node id. */
  openNode(nodeId: string, title: string): Artifact {
    ensureHydrated()
    const id = artifactId('node', nodeId)
    const existing = state.byId[id]
    const a: Artifact = existing ?? { id, kind: 'node', title, turnId: null, output: null, expansions: [], discover: null, pathfind: null, roadmap: null, from: '', to: '', nodeId, context: {}, createdAt: Date.now() }
    setState(openId({ ...state, byId: { ...state.byId, [id]: a } }, id))
    return a
  },

  /** A market list made from an attached file: no chat turn holds it, so it is kept like a node card. */
  addList(output: Record<string, unknown>, context: Record<string, unknown> = {}): Artifact {
    ensureHydrated()
    const made: Artifact = { ...fromTurn(0, { capability: 'discover', output } as unknown as ChatResponse)!, turnId: null, context }
    setState(openId({ ...state, byId: { ...state.byId, [made.id]: made } }, made.id))
    return made
  },

  /** Opens the tagging tab of an uploaded project. */
  openTag(projectId: string, filename: string, context: object): Artifact {
    ensureHydrated()
    const a: Artifact = { id: `tag:${projectId}`, kind: 'tag', title: `Tagging: ${filename}`, turnId: null, output: null, expansions: [], discover: null, pathfind: null, roadmap: null, from: '', to: '', nodeId: '', context: { ...context }, createdAt: Date.now() }
    setState(openId({ ...state, byId: { ...state.byId, [a.id]: a } }, a.id))
    return a
  },

  /** Makes an id the active tab, reopening it if it was closed. No-op for an unknown id. */
  activate(id: string): void {
    if (!(id in state.byId) || state.activeId === id) return
    setState(openId(state, id))
  },

  /** Hides a tab; its data stays in `byId`, so opening it again (by id) restores it. */
  close(id: string): void {
    if (!state.openIds.includes(id)) return
    const openIds = state.openIds.filter((x) => x !== id)
    const activeId = state.activeId === id ? (openIds.at(-1) ?? null) : state.activeId
    setState({ ...state, openIds, activeId })
  },

  /** A brand-new chat: every artifact is gone. Rebinds to the `_new` bucket (not whatever
   *  conversation was showing before) so the empty state is what gets persisted. */
  reset(): void {
    session = null
    clientSeq = 0
    setState(EMPTY_STATE)
  },

  /** Purges an artifact for good; it will not reappear by id. */
  forget(id: string): void {
    if (!(id in state.byId)) return
    const byIdOut = { ...state.byId }
    delete byIdOut[id]
    const openIds = state.openIds.filter((x) => x !== id)
    const activeId = state.activeId === id ? (openIds.at(-1) ?? null) : state.activeId
    setState({ byId: byIdOut, openIds, activeId })
  },

  /** Deletes a whole conversation's persisted artifacts (its localStorage bucket), for when the
   *  conversation itself is deleted. If it is the one currently showing, the store clears too
   *  (the session id itself does not change here; whoever deletes the conversation also navigates
   *  away and calls `bindSession` again). */
  forgetSession(sessionId: string): void {
    ensureHydrated()
    const p = profileKey()
    if (root[p]?.[sessionKey(sessionId)]) {
      const sessions = { ...root[p] }
      delete sessions[sessionKey(sessionId)]
      root = { ...root, [p]: sessions }
      saveRoot(root)
    }
    if (session === sessionId) setState(EMPTY_STATE)
  },

  /** Deletes everything this browser saved for a profile, for "Erase everything". */
  forgetProfile(profileId: string): void {
    ensureHydrated()
    const rest = { ...root }
    delete rest[profileId]
    root = rest
    saveRoot(root)
    if (profileKey() !== profileId) return
    // Not setState: that would write the profile's entry straight back.
    state = EMPTY_STATE
    rebuildSnapshot()
    listeners.forEach((l) => l())
  },

  /** Appends a client-fetched "Expand" batch (map/successors) to an open artifact. */
  addExpansion(id: string, batch: Record<string, unknown>): void {
    const cur = state.byId[id]
    if (!cur) return
    setState(patchArtifact(id, { expansions: [...cur.expansions, batch] }))
  },

  /** Records a discover run (its output and the picks that produced it) on an artifact. */
  setDiscoverRun(id: string, run: DiscoverRun): void {
    if (!(id in state.byId)) return
    setState(patchArtifact(id, { discover: run }))
  },

  /** Shallow-merges into an artifact's free-form context (the depth/breadth/suites a panel wants
   *  to remember between renders). */
  setContext(id: string, patch: Record<string, unknown>): void {
    const cur = state.byId[id]
    if (!cur) return
    setState(patchArtifact(id, { context: { ...cur.context, ...patch } }))
  },
}

const subscribe = (l: () => void) => artifacts.subscribe(l)
const getSnapshot = () => artifacts.getSnapshot()

/** The open tabs and the active one, re-rendering whenever either changes. */
export const useArtifacts = (): ArtifactSnapshot => useSyncExternalStore(subscribe, getSnapshot)
