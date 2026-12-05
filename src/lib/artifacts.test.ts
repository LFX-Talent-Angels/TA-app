import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import discPlain from '../fixtures/disc-plain.json'
import map from '../fixtures/map.json'
import pathfind from '../fixtures/pathfind.json'
import predecessors from '../fixtures/predecessors.json'
import roadmap from '../fixtures/roadmap.json'
import successors from '../fixtures/successors.json'
import type { ChatResponse } from '@/api/types'
import { artifactId, domKey, fnv1a, fromTurn, norm } from './artifacts'

// Node has no working localStorage (the global exists but throws on use), so every test gets its
// own in-memory stand-in, assigned before the module under test is re-imported fresh.
function stubStorage() {
  const store = new Map<string, string>()
  const storage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, v) },
    removeItem: (k: string) => { store.delete(k) },
    clear: () => { store.clear() },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: storage, writable: true, configurable: true })
  return storage
}

/** A fresh copy of the module, isolated from any other test's singleton state. */
async function freshArtifacts() {
  vi.resetModules()
  return import('./artifacts')
}

const base: ChatResponse = {
  session_id: 's1', text: '', kind: 'capability', capability: null, output: null, results: [],
  pending_count: 0, pending: null, bound_label: null, source_note: null, files: [], usage: null, request: null,
}

const resp = (capability: string, output: Record<string, unknown>): ChatResponse => ({ ...base, capability, output })

const mapResp = resp('map', map as unknown as Record<string, unknown>)
const successorsResp = resp('successors', successors as unknown as Record<string, unknown>)
const roadmapResp = resp('roadmap', roadmap as unknown as Record<string, unknown>)
const pathfindResp = resp('pathfind', pathfind as unknown as Record<string, unknown>)
const discoverResp = resp('discover', discPlain as unknown as Record<string, unknown>)

beforeEach(() => {
  stubStorage()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('norm / fnv1a / domKey', () => {
  it('norm trims, lowercases and collapses whitespace', () => {
    expect(norm('  Chef   Supreme \n')).toBe('chef supreme')
  })

  it('fnv1a is a deterministic 8-hex-digit hash', () => {
    expect(fnv1a('chef')).toMatch(/^[0-9a-f]{8}$/)
    expect(fnv1a('chef')).toBe(fnv1a('chef'))
    expect(fnv1a('chef')).not.toBe(fnv1a('sous chef'))
  })

  it('domKey keeps an id HTML-id-safe and letter-led', () => {
    expect(domKey('map:ab12cd34')).toBe('map-ab12cd34')
    expect(domKey('path:c1')).toBe('path-c1')
    expect(domKey('123abc')).toMatch(/^a-/)
    expect(domKey('node:日本語 café')).toMatch(/^[A-Za-z][A-Za-z0-9_-]*$/)
  })

  it('artifactId is stable across equivalent seeds (case/whitespace) and differs by kind', () => {
    expect(artifactId('map', 'Chef ')).toBe(artifactId('map', ' chef'))
    expect(artifactId('map', 'chef')).not.toBe(artifactId('successors', 'chef'))
  })
})

describe('fromTurn: ids and titles per capability', () => {
  it('map', () => {
    const a = fromTurn(1, mapResp)
    expect(a?.kind).toBe('map')
    expect(a?.id).toBe(artifactId('map', (map as { query: string }).query))
    // The title is the start node's label, not the id the query carried.
    expect(a?.title).toBe('Map: use object-oriented programming')
    expect(a?.output).toEqual(map)
  })

  it('successors', () => {
    const a = fromTurn(1, successorsResp)
    expect(a?.kind).toBe('successors')
    expect(a?.title).toBe(`What comes next: ${(successors as { x: string }).x}`)
  })

  it('predecessors: its own tab, titled by the skill name even when it was asked by id', () => {
    const a = fromTurn(1, resp('predecessors', predecessors as unknown as Record<string, unknown>))
    expect(a?.kind).toBe('predecessors')
    expect(a?.title).toBe('What comes before: align software with system architectures')
    expect(a?.id).toBe(artifactId('predecessors', predecessors.x))
    expect(a?.output).toBe(predecessors)
  })

  it('a walk with no resolved start is titled with what was asked', () => {
    const output = { x: 'blorb', suites: { esco: { status: 'not_found', start: null } } }
    expect(fromTurn(1, resp('predecessors', output))?.title).toBe('What comes before: blorb')
  })

  it('re-running a walk with another depth stays on the same tab and takes the new data', async () => {
    const { artifacts } = await freshArtifacts()
    const first = artifacts.addFromTurn(1, resp('predecessors', predecessors as unknown as Record<string, unknown>))!
    artifacts.addFromTurn(2, resp('predecessors', { ...(predecessors as unknown as Record<string, unknown>), depth: 3 }))
    const snap = artifacts.getSnapshot()
    expect(snap.open).toHaveLength(1)
    expect(snap.active?.id).toBe(first.id)
    expect(snap.active?.output?.depth).toBe(3)
  })

  it('roadmap opens a path artifact, in its `roadmap` slot', () => {
    const a = fromTurn(1, roadmapResp)
    expect(a?.kind).toBe('path')
    const r = roadmap as { from: string; to: string }
    expect(a?.title).toBe(`Path: ${r.from} to ${r.to}`)
    expect(a?.from).toBe(r.from)
    expect(a?.to).toBe(r.to)
    expect(a?.roadmap).toEqual(roadmap)
    expect(a?.pathfind).toBeNull()
    expect(a?.output).toBeNull()
  })

  it('pathfind opens a path artifact too, in its `pathfind` slot, with the same id as the matching roadmap', () => {
    const a = fromTurn(1, pathfindResp)
    expect(a?.kind).toBe('path')
    const p = pathfind as { start: string; target: string }
    expect(a?.title).toBe(`Path: ${p.start} to ${p.target}`)
    expect(a?.pathfind).toEqual(pathfind)
    expect(a?.roadmap).toBeNull()
    const b = fromTurn(2, roadmapResp)
    expect(b?.id).toBe(a?.id)
  })

  it('discover carries its output inside `discover.output`, not the shared `output` field', () => {
    const a = fromTurn(1, discoverResp)
    expect(a?.kind).toBe('discover')
    expect(a?.output).toBeNull()
    expect(a?.discover?.output).toEqual(discPlain)
    const n = (discPlain as { items: unknown[] }).items.length
    expect(a?.title).toBe(`Market list: ${n} items`)
  })

  it('returns null for a turn with no capability output (chat, locate, a bare command)', () => {
    expect(fromTurn(1, { ...base, capability: null, output: null })).toBeNull()
    expect(fromTurn(1, { ...base, capability: 'locate', output: null })).toBeNull()
    expect(fromTurn(1, { ...base, capability: 'map', output: null })).toBeNull()
  })
})

describe('artifacts store', () => {
  it('addFromTurn opens a tab and makes it active', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    const a = artifacts.addFromTurn(1, mapResp)
    expect(a).not.toBeNull()
    const snap = artifacts.getSnapshot()
    expect(snap.open.map((x) => x.id)).toEqual([a!.id])
    expect(snap.activeId).toBe(a!.id)
  })

  it('dedupes: asking the same map question again updates the same tab, not a new one', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    const first = artifacts.addFromTurn(1, mapResp)!
    const second = artifacts.addFromTurn(2, mapResp)!
    expect(second.id).toBe(first.id)
    expect(second.turnId).toBe(2)
    expect(artifacts.getSnapshot().open).toHaveLength(1)
  })

  it('a pathfind turn and a roadmap turn for the same pair merge into one path artifact with both slots', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    const a = artifacts.addFromTurn(1, pathfindResp)!
    expect(a.pathfind).toEqual(pathfind)
    expect(a.roadmap).toBeNull()
    const b = artifacts.addFromTurn(2, roadmapResp)!
    expect(b.id).toBe(a.id)
    expect(b.pathfind).toEqual(pathfind)
    expect(b.roadmap).toEqual(roadmap)
    expect(artifacts.getSnapshot().open).toHaveLength(1)
  })

  it('`all` includes closed artifacts, not just open tabs', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    const a = artifacts.addFromTurn(1, mapResp)!
    artifacts.addFromTurn(2, successorsResp)
    artifacts.close(a.id)
    const snap = artifacts.getSnapshot()
    expect(snap.open.map((x) => x.id)).not.toContain(a.id)
    expect(snap.all.map((x) => x.id)).toContain(a.id)
    expect(snap.all).toHaveLength(2)
  })

  it('openNode dedupes on the node id', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    const a = artifacts.openNode('esco:skill:1', 'Node 1')
    const b = artifacts.openNode('esco:skill:1', 'Node 1 again')
    expect(b.id).toBe(a.id)
    expect(artifacts.getSnapshot().open).toHaveLength(1)
  })

  it('activate, close, and forget', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    const a = artifacts.addFromTurn(1, mapResp)!
    const b = artifacts.addFromTurn(2, successorsResp)!
    artifacts.activate(a.id)
    expect(artifacts.getSnapshot().activeId).toBe(a.id)

    artifacts.close(a.id)
    let snap = artifacts.getSnapshot()
    expect(snap.open.map((x) => x.id)).toEqual([b.id])
    expect(snap.activeId).toBe(b.id)

    // Re-adding the same question reopens the closed tab instead of losing its data.
    const reopened = artifacts.addFromTurn(3, mapResp)!
    expect(reopened.id).toBe(a.id)
    snap = artifacts.getSnapshot()
    expect(snap.open.map((x) => x.id).sort()).toEqual([a.id, b.id].sort())

    artifacts.forget(a.id)
    snap = artifacts.getSnapshot()
    expect(snap.open.map((x) => x.id)).toEqual([b.id])
    // Forgotten for good: asking again opens a brand new tab with fresh data.
    const again = artifacts.addFromTurn(4, mapResp)!
    expect(again.turnId).toBe(4)
  })

  it('addExpansion appends batches; setDiscoverRun and setContext merge onto an artifact', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    const a = artifacts.addFromTurn(1, mapResp)!
    artifacts.addExpansion(a.id, { nodes: [{ id: 'x' }] })
    artifacts.addExpansion(a.id, { nodes: [{ id: 'y' }] })
    let found = artifacts.getSnapshot().open.find((x) => x.id === a.id)!
    expect(found.expansions).toHaveLength(2)

    const d = artifacts.addFromTurn(2, discoverResp)!
    artifacts.setDiscoverRun(d.id, { output: discPlain as unknown as Record<string, unknown>, picks: ['chef=esco:occupation:1'] })
    found = artifacts.getSnapshot().open.find((x) => x.id === d.id)!
    expect(found.discover?.picks).toEqual(['chef=esco:occupation:1'])

    artifacts.setContext(a.id, { depth: 3 })
    artifacts.setContext(a.id, { breadth: 4 })
    found = artifacts.getSnapshot().open.find((x) => x.id === a.id)!
    expect(found.context).toEqual({ depth: 3, breadth: 4 })
  })

  it('reset clears every artifact', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.addFromTurn(1, mapResp)
    artifacts.addFromTurn(2, successorsResp)
    artifacts.reset()
    expect(artifacts.getSnapshot().open).toEqual([])
    expect(artifacts.getSnapshot().activeId).toBeNull()
  })

  it('getSnapshot works on a fresh module without calling hydrate() first', async () => {
    const { artifacts } = await freshArtifacts()
    expect(artifacts.getSnapshot()).toEqual({ open: [], active: null, activeId: null, all: [] })
  })

  it('a fresh module merges onto previously persisted data instead of clobbering it', async () => {
    const mod1 = await freshArtifacts()
    mod1.artifacts.hydrate()
    mod1.artifacts.bindSession('sess-merge')
    const a = mod1.artifacts.addFromTurn(1, mapResp)!

    // A second, independent module instance (another call site, before `hydrate()`/`bindSession`
    // have run on it) adds a turn of its own. It must not have clobbered what sess-merge already
    // had persisted: reloading that session afterwards still finds it.
    const mod2 = await freshArtifacts()
    mod2.artifacts.addFromTurn(1, successorsResp)

    const mod3 = await freshArtifacts()
    mod3.artifacts.hydrate()
    mod3.artifacts.bindSession('sess-merge')
    expect(mod3.artifacts.getSnapshot().open.map((x) => x.id)).toEqual([a.id])
  })

  it('hydrate survives corrupt JSON in storage: starts from empty state, does not throw', async () => {
    localStorage.setItem('ta.artifacts.v1', '{not valid json')
    const { artifacts } = await freshArtifacts()
    expect(() => artifacts.hydrate()).not.toThrow()
    artifacts.bindSession(null)
    expect(artifacts.getSnapshot().open).toEqual([])
  })

  it('persists across a reload (same profile, same session) and restores on bindSession', async () => {
    const mod1 = await freshArtifacts()
    mod1.artifacts.hydrate()
    mod1.artifacts.bindSession('sess-1')
    const a = mod1.artifacts.addFromTurn(1, mapResp)!
    mod1.artifacts.openNode('esco:skill:1', 'Node 1')

    // Simulate a reload: a fresh module instance, same backing storage.
    const mod2 = await freshArtifacts()
    mod2.artifacts.hydrate()
    mod2.artifacts.bindSession('sess-1')
    const snap = mod2.artifacts.getSnapshot()
    expect(snap.open.map((x) => x.id).sort()).toEqual(expect.arrayContaining([a.id]))
    expect(snap.open).toHaveLength(2)
  })

  it('bindSession with turns rebuilds capability artifacts from server truth and keeps client-opened ones', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.bindSession('sess-2')
    const node = artifacts.openNode('esco:skill:9', 'Node 9')
    artifacts.bindSession('sess-2', [{ response: mapResp }, { response: successorsResp }])
    const snap = artifacts.getSnapshot()
    const kinds = snap.open.map((x) => x.kind).sort()
    expect(kinds).toEqual(['map', 'node', 'successors'])
    expect(snap.open.some((x) => x.id === node.id)).toBe(true)
  })

  it('switching sessions swaps the visible artifacts', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.bindSession('sess-a')
    artifacts.addFromTurn(1, mapResp)
    artifacts.bindSession('sess-b')
    expect(artifacts.getSnapshot().open).toEqual([])
    artifacts.addFromTurn(1, successorsResp)
    artifacts.bindSession('sess-a')
    expect(artifacts.getSnapshot().open.map((x) => x.kind)).toEqual(['map'])
    artifacts.bindSession('sess-b')
    expect(artifacts.getSnapshot().open.map((x) => x.kind)).toEqual(['successors'])
  })

  it('forgetSession deletes a conversation\'s persisted artifacts and clears the store if it is the current one', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.bindSession('sess-forget')
    artifacts.addFromTurn(1, mapResp)
    artifacts.forgetSession('sess-forget')
    expect(artifacts.getSnapshot().open).toEqual([])

    // Gone for good: rebinding does not bring it back.
    artifacts.bindSession('sess-forget')
    expect(artifacts.getSnapshot().open).toEqual([])
  })

  it('forgetSession on a conversation that is not the current one leaves the current store alone', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.bindSession('sess-other')
    artifacts.addFromTurn(1, mapResp)
    artifacts.bindSession('sess-keep')
    const a = artifacts.addFromTurn(1, successorsResp)!
    artifacts.forgetSession('sess-other')
    expect(artifacts.getSnapshot().open.map((x) => x.id)).toEqual([a.id])
  })

  it('forgetProfile removes what the browser saved for that profile only', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.bindSession('sess-mine')
    artifacts.addFromTurn(1, mapResp)
    artifacts.forgetProfile('someone-else')
    expect(localStorage.getItem('ta.artifacts.v1')).toContain('sess-mine')
    artifacts.forgetProfile('shared') // the key used when no profile is chosen
    expect(localStorage.getItem('ta.artifacts.v1')).not.toContain('sess-mine')
    expect(artifacts.getSnapshot().open).toEqual([])
  })

  it('reset clears the current (unsaved) chat without touching other sessions\' persisted artifacts', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.bindSession('sess-untouched')
    artifacts.addFromTurn(1, mapResp)
    artifacts.bindSession(null)
    artifacts.addFromTurn(1, successorsResp)
    artifacts.reset()
    expect(artifacts.getSnapshot().open).toEqual([])
    artifacts.bindSession('sess-untouched')
    expect(artifacts.getSnapshot().open.map((x) => x.kind)).toEqual(['map'])
  })

  it('falls back to a smaller write (drops expansions) when the full write hits the storage quota', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.bindSession('sess-quota')
    const a = artifacts.addFromTurn(1, mapResp)!
    artifacts.addExpansion(a.id, { nodes: [{ id: 'x' }] })

    const spy = vi.spyOn(globalThis.localStorage, 'setItem')
    spy.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })

    expect(() => artifacts.setContext(a.id, { depth: 2 })).not.toThrow()
    expect(spy).toHaveBeenCalledTimes(2)
    const saved = JSON.parse(localStorage.getItem('ta.artifacts.v1')!)
    const slice = saved.shared['sess-quota']
    expect(slice.byId[a.id].expansions).toEqual([])
    expect(slice.byId[a.id].context).toEqual({ depth: 2 })
  })

  it('swallows a write failure entirely without throwing when even the smaller write fails', async () => {
    const { artifacts } = await freshArtifacts()
    artifacts.hydrate()
    artifacts.bindSession('sess-fail')
    const spy = vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation(() => { throw new Error('nope') })
    expect(() => artifacts.addFromTurn(1, mapResp)).not.toThrow()
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('a closed tab', () => {
  it('reopens on activate, and stays closed when the conversation is rebuilt', async () => {
    const { artifacts } = await freshArtifacts()
    const turns = [{ response: mapResp }, { response: successorsResp }]
    artifacts.bindSession('s1', turns)
    const [m, s] = artifacts.getSnapshot().open
    artifacts.close(s.id)
    artifacts.bindSession('s1', turns)
    expect(artifacts.getSnapshot().open.map((x) => x.id)).toEqual([m.id])
    artifacts.activate(s.id)
    expect(artifacts.getSnapshot().activeId).toBe(s.id)
  })
})
