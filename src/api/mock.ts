// Recorded real responses (src/fixtures) served in mock mode. Most answer the same way whatever
// the request, so every screen works without the backend. The exceptions, all for demos:
//  - a question that is a node id (a "pick") returns that one node, built from the fixtures;
//  - a question containing "chef" returns the recorded multi-taxonomy locate;
//  - map with a `start` id returns the recorded neighbourhood re-rooted on that id (SAMPLE
//    neighbours, not that node's real ones). A depth-1 map from an id already in map.json adds
//    three SAMPLE neighbours so Expand has something new to merge;
//  - route mode returns map-route.json (synthetic);
//  - "chef" as the start/from/skill returns an ambiguous suite, to demo the picker.
import { ApiError } from './errors'
import { getProfile } from './profile'
import type { ChatRequest, Fact, Me, Profile, SessionInfo, ChatResponse, DiscoverRequest, LlmSettings, LlmSettingsIn, MapRequest, MapResponse, NodeRef, PathfindRequest, PathfindResponse, QueryRequest, JobState, QueryResponse, SuccessorsRequest, SuccessorsResponse } from './types'

const MOCK_SESSION = 'mock-session'

// A simulated tag job: running for ~5 s, then done. `jobs` is module state, so it survives reloads of
// a page view only (a reload resets it and the job id is simply reported as running again).
const jobs = new Map<string, { t0: number; cancelled: boolean }>()
const JOB_SECONDS = 5
const ID = /^[a-z]+:[a-z]+:\S+$/i

// Loaded on demand so the fixtures stay out of the main bundle.
const fx = async <T = unknown>(name: string) => ((await import(`../fixtures/${name}.json`)) as { default: T }).default

const upper = (s: string) => ({ esco: 'ESCO', onet: 'O*NET', sfia: 'SFIA', bls: 'BLS', jobtech: 'JobTech' })[s] ?? s

async function knownNodes(): Promise<NodeRef[]> {
  const [q, loc] = await Promise.all([fx<QueryResponse>('query'), fx<QueryResponse>('locate')])
  return [...q.result.nodes, ...loc.results.flatMap((r) => r.nodes)]
}

async function pickedNode(id: string): Promise<QueryResponse> {
  const [q, loc, map] = await Promise.all([fx<QueryResponse>('query'), fx<QueryResponse>('locate'), fx<MapResponse>('map')])
  const known = [...q.result.nodes, ...loc.results.flatMap((r) => r.nodes)].find((n) => n.id === id)
  const m = map.nodes.find((n) => n.id === id)
  const [suite, kind] = id.split(':')
  const node: NodeRef = known ?? {
    id, suite: m?.suite ?? suite, source: m?.suite ?? suite, source_id: m?.cite ?? id,
    kind: m?.kind ?? kind[0].toUpperCase() + kind.slice(1), pref_label: m?.label ?? id, alt_labels: [], description: null, facts: {},
  }
  const result = { capability: 'locate', suite: node.suite, nodes: [node], edges: [], evidence: [], confidence: 1, warnings: [], routes: [] }
  return {
    ...q, plan: ['locate'], suite: node.suite, suites: [node.suite], result, results: [result],
    answer: `${upper(node.suite)}: ${node.pref_label} (${node.kind}, confidence 100%)\n\nSources used: ${upper(node.suite)}`,
  }
}

const isChef = (t?: string | null) => t?.trim().toLowerCase() === 'chef'

async function chefCandidates() {
  const loc = await fx<QueryResponse>('locate')
  return (loc.results.find((r) => r.suite === 'bls')?.nodes ?? []).map((n) => ({ id: n.id, label: n.pref_label, kind: n.kind }))
}

const result = (r: QueryResponse) => (r.results.length ? r.results : [r.result])

async function chatReply(text: string): Promise<ChatResponse> {
  const q = await fx<QueryResponse>('query')
  const base: ChatResponse = { session_id: MOCK_SESSION, text: '', kind: 'chat', capability: null, output: null, results: [], pending_count: 0, pending: null, bound_label: null, source_note: null, files: [], usage: q.usage, request: null }
  const t = text.trim()
  const slash = /^\/(\S+)\s*(.*)$/.exec(t)
  if (slash) {
    const [, name, arg] = slash
    if (name === 'help') return { ...base, kind: 'command', text: (await fx<{ help: string }>('chat-help')).help }
    if (name === 'connect' || name === 'login') return { ...base, kind: 'command', request: 'login' }
    if (name === 'model') return { ...base, kind: 'command', request: 'model_pick' }
    if (name === 'map' || name === 'successors' || name === 'predecessors' || name === 'roadmap') {
      const output = (await fx<Record<string, unknown>>(name === 'map' ? (arg.includes('--route') ? 'map-route' : 'map') : name)) as Record<string, unknown>
      const files = name === 'map' ? ['map.json', 'map.html'] : [`${name}.json`, `${name}.html`]
      return { ...base, kind: 'capability', capability: name, output, files, usage: null, text: `Sample ${name} for "${arg}". The full result is in the canvas.` }
    }
    if (name === 'discover' || name === 'tag') return { ...base, kind: 'command', text: 'That reads a file on the server, so it is off in sample data.' }
    return { ...base, kind: 'command', text: `${t.split(' ')[0]} isn't a command. /help lists the ones I know.` }
  }
  // The plain-language phrases the kernel routes to a capability without a slash command.
  const path = /^(?:path|roadmap) from (.+?) to (.+)$/i.exec(t)
  if (path && !/chef/i.test(t)) {
    const output = await fx<Record<string, unknown>>('pathfind')
    return { ...base, capability: 'pathfind', output, text: `Sample path from ${path[1]} to ${path[2]}.` }
  }
  const before = /^(?:what comes before|what do i need before|prerequisites of) (.+?)\??$/i.exec(t)
  if (before) {
    const output = await fx<Record<string, unknown>>('predecessors')
    return { ...base, capability: 'predecessors', output, text: `Sample predecessors for "${before[1]}". The full result is in the canvas.` }
  }
  if (/^connect these:/i.test(t)) {
    const output = await fx<Record<string, unknown>>('disc-plain')
    return { ...base, capability: 'discover', output, text: 'Sample market list: how your items connect in the graph.' }
  }
  if (ID.test(t)) {
    const p = await pickedNode(t)
    return { ...base, text: p.answer, capability: 'locate', results: result(p), usage: p.usage }
  }
  if (/^\d$/.test(t)) return { ...base, text: `Picked option ${t}. (Sample data: the same answer comes back.)`, results: result(q).slice(0, 1) }
  const pick = /^(.+) in (ESCO|O\*NET|SFIA|BLS|JobTech)$/.exec(t)
  if (pick) {
    const suite = ({ ESCO: 'esco', 'O*NET': 'onet', SFIA: 'sfia', BLS: 'bls', JobTech: 'jobtech' } as Record<string, string>)[pick[2]]
    const hit = (await knownNodes()).find((n) => n.suite === suite && n.pref_label.toLowerCase() === pick[1].toLowerCase())
    if (hit) {
      const p = await pickedNode(hit.id)
      return { ...base, text: p.answer, capability: 'locate', results: result(p), usage: p.usage }
    }
  }
  const key = /chef/i.test(t) ? 'locate' : 'query'
  const r = await fx<QueryResponse>(key)
  return { ...base, pending: /^\s*\d+\.\s/m.test(r.answer) || r.results.some((x) => x.warnings.includes('ambiguous')) ? 'choice' : null, text: r.answer, capability: r.capability, results: result(r), usage: r.usage }
}

let llmMock: LlmSettings | null = null

async function llmSettings(): Promise<LlmSettings> {
  llmMock ??= await fx<LlmSettings>('llm-settings')
  return llmMock
}

async function mockJob(id: string) {
  const done = await fx<JobState>('job')
  const j = jobs.get(id) ?? { t0: Date.now(), cancelled: false }
  jobs.set(id, j)
  const secs = (Date.now() - j.t0) / 1000
  const step = Math.min(done.step?.total ?? 3, Math.floor((secs / JOB_SECONDS) * (done.step?.total ?? 3)))
  const total = done.step?.total ?? 3
  if (j.cancelled) return { ...done, id, status: 'cancelled', cancel_requested: true, finished_at: new Date().toISOString(), result: null, step: { label: done.step?.label ?? 'tagging', done: step, total } }
  if (secs >= JOB_SECONDS) return { ...done, id }
  return { ...done, id, status: 'running', finished_at: null, result: null, progress: [`${step}/${total} units tagged`], step: { label: done.step?.label ?? 'tagging', done: step, total } }
}

// --- sample profiles (opt-in: localStorage ta.mockProfiles = "1"), so the profile screens demo
// without a server in local mode. Two people with different memory and conversations.
const mockProfiles = (): boolean => {
  try {
    return localStorage.getItem('ta.mockProfiles') === '1'
  } catch {
    return false
  }
}
const PEOPLE: Profile[] = [
  { id: 'ana', display_name: 'Ana', created_at: '2026-12-01T09:00:00Z' },
  { id: 'bo', display_name: 'Bo', created_at: '2026-12-02T09:00:00Z' },
]
const memory: Record<string, Fact[]> = {
  ana: [
    { key: 'a000000001', kind: 'current', text: 'Current job (esco): data analyst' },
    { key: 'a000000002', kind: 'goal', text: 'Goal: data scientist' },
  ],
  bo: [{ key: 'b000000001', kind: 'rejected', text: 'Not your job (you said so): nurse assistant' }],
}
const threads: Record<string, SessionInfo[]> = {
  ana: [
    { id: 'ana-1', title: 'compare web developer and software developer', updated_at: '2026-12-05T10:00:00Z' },
    { id: 'ana-2', title: 'path from data analyst to data scientist', updated_at: '2026-12-04T10:00:00Z' },
  ],
  bo: [{ id: 'bo-1', title: 'what is the pay for midwives in BLS?', updated_at: '2026-12-03T10:00:00Z' }],
}

// Recorded conversation turns, so `/c/:id` and the rail can be exercised in sample data.
const TURNS: Record<string, string[]> = {
  'ana-1': ['compare web developer and software developer in ESCO'],
  'ana-2': ['path from data analyst to data scientist'],
  'bo-1': ['what is the pay for midwives in BLS?'],
  // Two artifacts in one conversation, for reload and `?a=` deep links.
  'demo-canvas': ['/map use object-oriented programming', '/successors marketing principles'],
}

function profileRoutes(method: string, path: string, body: unknown): unknown {
  if (!mockProfiles()) throw new ApiError(404, 'Profiles need TA_AUTH_MODE=local on the server.')
  const me = getProfile() ?? ''
  if (method === 'GET' && path === '/v1/profiles') return PEOPLE
  if (method === 'POST' && path === '/v1/profiles') {
    const name = (body as { display_name: string }).display_name
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'user'
    const made = { id, display_name: name, created_at: new Date().toISOString() }
    PEOPLE.push(made)
    memory[id] = []
    threads[id] = []
    return made
  }
  if (method === 'DELETE' && path.startsWith('/v1/profiles/')) {
    const id = path.split('/')[3]
    PEOPLE.splice(PEOPLE.findIndex((p) => p.id === id), 1)
    return { id, erased: true }
  }
  const profile = PEOPLE.find((p) => p.id === me)
  if (!profile) throw new ApiError(401, 'Choose a profile first: send X-TA-User.')
  if (method === 'GET' && path === '/v1/me') {
    const out: Me = { profile, facts: memory[me] ?? [], sessions: (threads[me] ?? []).length, remembered_turns: 3 * (threads[me] ?? []).length }
    return out
  }
  if (method === 'DELETE' && path.startsWith('/v1/me/facts/')) {
    memory[me] = (memory[me] ?? []).filter((f) => f.key !== path.split('/')[4])
    return { forgotten: true }
  }
  if (method === 'GET' && path === '/v1/sessions') return threads[me] ?? []
  throw new ApiError(404, 'no sample route')
}

export async function mockResponse(method: string, path: string, body?: unknown): Promise<unknown> {
  const key = `${method} ${path}`
  if (path === '/v1/profiles' || path.startsWith('/v1/profiles/') || path === '/v1/me' || path.startsWith('/v1/me/') || (method === 'GET' && path === '/v1/sessions')) {
    return profileRoutes(method, path, body)
  }
  if (method === 'DELETE' && path.startsWith('/v1/sessions/') && mockProfiles()) {
    const id = path.split('/')[3]
    for (const k of Object.keys(threads)) threads[k] = threads[k].filter((t) => t.id !== id)
  }
  if (key === 'GET /v1/health') return fx('health')
  if (key === 'GET /v1/capabilities') return fx('manifest')
  if (key === 'POST /v1/query' || key === 'POST /v1/capabilities/locate' || key === 'POST /v1/capabilities/connect') {
    const text = ((body as QueryRequest | undefined)?.question ?? '').trim()
    if (ID.test(text)) return pickedNode(text)
    // A pick sends the exact name plus the suite (the live API does not read ids here).
    const suite = (body as QueryRequest | undefined)?.suite
    if (suite) {
      const hit = (await knownNodes()).find((n) => n.suite === suite && n.pref_label.toLowerCase() === text.toLowerCase())
      if (hit) return pickedNode(hit.id)
    }
    return fx(/chef/i.test(text) ? 'locate' : 'query')
  }
  if (key === 'POST /v1/capabilities/map') {
    const req = (body ?? {}) as MapRequest
    if (req.route_from) return fx('map-route')
    const map = await fx<MapResponse>('map')
    const start = req.start
    if (isChef(start)) {
      const esco = { ...map.suites.esco, status: 'ambiguous', start: null, nodes: 0, candidates: await chefCandidates() }
      return { ...map, suites: { ...map.suites, esco }, nodes: [], edges: [] }
    }
    if (!start || !ID.test(start)) return map
    if (req.depth === 1 && map.nodes.some((n) => n.id === start)) {
      const from = map.nodes.find((n) => n.id === start)!
      const nodes = [1, 2, 3].map((i) => ({ ...from, id: `${start}~sample-${i}`, label: `Sample neighbour ${i} of ${from.label}`, kind: 'Skill', level: 1, cite: '' }))
      const edges = nodes.map((n) => ({ from_id: start, to_id: n.id, relation: 'related', graph_edge: 'RELATED_TO', strength: 'optional', suite: from.suite }))
      return { ...map, nodes: [{ ...from, level: 0 }, ...nodes], edges }
    }
    const rerooted = JSON.parse(JSON.stringify(map).replaceAll(map.nodes[0].id, start)) as MapResponse
    const known = (await knownNodes()).find((n) => n.id === start)
    if (known) Object.assign(rerooted.nodes[0], { label: known.pref_label, kind: known.kind, suite: known.suite })
    return rerooted
  }
  if (key === 'POST /v1/chat') {
    const req = body as ChatRequest
    const reply = await chatReply(req.text)
    return { ...reply, session_id: req.session_id ?? MOCK_SESSION }
  }
  if (key === 'GET /v1/chat/commands') return fx('chat-commands')
  if (method === 'GET' && /^\/v1\/chat\/[^/]+\/turns$/.test(path)) {
    const id = decodeURIComponent(path.split('/')[3])
    const texts = TURNS[id] ?? []
    return Promise.all(texts.map(async (text) => ({ text, response: await chatReply(text) })))
  }
  if (method === 'POST' && /^\/v1\/chat\/[^/]+\/cancel$/.test(path)) return { cancelled: false }
  if (key === 'GET /v1/settings/llm') return llmSettings()
  if (key === 'POST /v1/settings/llm/test') return { ok: true, message: 'the model answered (sample data)' }
  if (key === 'PUT /v1/settings/llm') {
    const b = body as LlmSettingsIn
    const cur = await llmSettings()
    const model = b.model || cur.providers.find((p) => p.id === b.provider)?.default_model || ''
    llmMock = { ...cur, current: { provider: b.provider === 'none' ? 'none' : 'litellm', preset: b.provider, model, answer_mode: b.answer_mode ?? cur.current.answer_mode, reasoning: b.reasoning ?? cur.current.reasoning }, saved_file: true }
    return { ...llmMock, warnings: [] }
  }
  if (key === 'DELETE /v1/settings/llm') {
    llmMock = null
    return llmSettings()
  }
  if (key === 'POST /v1/capabilities/pathfind') {
    const p = await fx<PathfindResponse>('pathfind')
    if (isChef((body as PathfindRequest | undefined)?.from)) {
      return { ...p, suites: { esco: { status: 'ambiguous', warnings: [], side: 'from', candidates: (await chefCandidates()).map(({ id, label }) => ({ id, label })) } } }
    }
    return p
  }
  if (key === 'POST /v1/capabilities/roadmap') return fx('roadmap')
  if (key === 'POST /v1/capabilities/successors') {
    const r = await fx<SuccessorsResponse>('successors')
    if (isChef((body as SuccessorsRequest | undefined)?.skill)) {
      const cands = (await chefCandidates()).map((c) => ({ ...c, side: 'start' }))
      return { ...r, suites: { esco: { status: 'ambiguous', start: null, candidates: cands, warnings: [] } } }
    }
    return r
  }
  if (key === 'POST /v1/capabilities/discover') {
    return fx((body as DiscoverRequest | undefined)?.picks?.length ? 'disc-picked' : 'disc-plain')
  }
  if (key === 'POST /v1/sessions') return { session_id: MOCK_SESSION }
  if (key === 'POST /v1/jobs') {
    jobs.set('mock-job-1', { t0: Date.now(), cancelled: false })
    return mockJob('mock-job-1')
  }
  if (method === 'GET' && path.startsWith('/v1/jobs/')) return mockJob(path.split('/')[3])
  if (method === 'POST' && path.endsWith('/cancel')) {
    const id = path.split('/')[3]
    const j = jobs.get(id) ?? { t0: Date.now(), cancelled: false }
    jobs.set(id, { ...j, cancelled: true })
    return mockJob(id)
  }
  if (method === 'GET' && path.endsWith('/history')) return { session_id: MOCK_SESSION, turns: [] }
  if (method === 'DELETE' && path.startsWith('/v1/sessions/')) {
    return { session_id: path.split('/')[3], session_files_deleted: 0, history_deleted: true }
  }
  throw new Error(`no fixture for ${key}`)
}
