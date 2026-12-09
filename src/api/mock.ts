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
import { listItems, readText } from '@/lib/tagging'
import type { AttachmentInfo, ChatRequest, Fact, Me, Profile, SessionInfo, ChatResponse, DiscoverRequest, LlmSettings, LlmSettingsIn, MapRequest, MapResponse, NodeRef, PathfindRequest, PathfindResponse, QueryRequest, JobState, QueryResponse, SuccessorsRequest, SuccessorsResponse, TagDecision, TagDecisionResult, TagFileKind, TagFiles, TagRow, TagUpload } from './types'

const MOCK_SESSION = 'mock-session'

// A simulated tag job: running for ~2 s, then done. `jobs` is module state: after a reload an old
// job id is reported as done.
const jobs = new Map<string, { t0: number; cancelled: boolean }>()
const JOB_SECONDS = 2
let jobSeq = 0
const newJob = () => {
  // Unique across reloads, as real job ids are: a repeated id would not be polled again.
  const id = `mock-job-${Date.now().toString(36)}-${++jobSeq}`
  jobs.set(id, { t0: Date.now(), cancelled: false })
  return id
}
const jobRunning = (id: string) => {
  const j = jobs.get(id)
  return !!j && !j.cancelled && Date.now() - j.t0 < JOB_SECONDS * 1000
}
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
      let output = (await fx<Record<string, unknown>>(name === 'map' ? (arg.includes('--route') ? 'map-route' : 'map') : name)) as Record<string, unknown>
      if (name === 'roadmap' && /chef/i.test(arg)) {
        // An unclear start: the roadmap comes back with candidates and no steps, like the engine.
        const cands = (await chefCandidates()).map((c) => ({ id: c.id, label: c.label, kind: 'Occupation', side: 'from' }))
        output = { ...output, from: 'chef', to: 'cook', steps: [], suites: { esco: { status: 'ambiguous', start: null, target: null, candidates: cands, items: 0, warnings: [] } } }
      }
      const files = name === 'map' ? ['map.json', 'map.html'] : [`${name}.json`, `${name}.html`]
      return { ...base, kind: 'capability', capability: name, output, files, usage: null, text: `Sample ${name} for "${arg}". The full result is in the canvas.` }
    }
    if (name === 'discover' || name === 'tag') return { ...base, kind: 'command', text: 'That reads a file on the server, so it is off in sample data.' }
    return { ...base, kind: 'command', text: `${t.split(' ')[0]} isn't a command. /help lists the ones I know.` }
  }
  if (/^(skills?|jobs?)[?.!]*$/i.test(t)) return { ...base, usage: null, source_note: 'From Talent Angels', text: 'Which specific job title or skill would you like to look up?', clarify_options: ['software developer', 'data analyst', 'Python', 'how can you help?'] }
  // A greeting must not come back as a list of jobs.
  if (/^(hi|hello|hey)\b[\s!.]*$/i.test(t)) return { ...base, usage: null, source_note: 'From Talent Angels', text: 'Hello. This is sample data: only a few recorded examples work, such as “chef” or /map use object-oriented programming. For real answers, start the engine and turn sample data off.' }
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
  // A job from before a reload has ended.
  const j = jobs.get(id) ?? { t0: 0, cancelled: false }
  const secs = (Date.now() - j.t0) / 1000
  const step = Math.min(done.step?.total ?? 3, Math.floor((secs / JOB_SECONDS) * (done.step?.total ?? 3)))
  const total = done.step?.total ?? 3
  if (j.cancelled) return { ...done, id, status: 'cancelled', cancel_requested: true, finished_at: new Date().toISOString(), result: null, step: { label: done.step?.label ?? 'tagging', done: step, total } }
  if (secs >= JOB_SECONDS) return { ...done, id }
  return { ...done, id, status: 'running', finished_at: null, result: null, progress: [`${step}/${total} units tagged`], step: { label: done.step?.label ?? 'tagging', done: step, total } }
}

// --- a sample tagging project (one at a time; a reload starts it from the fixture again) ---------
let project: { filename: string; rows: TagRow[]; firstJob: string; rebuild: string; saved: boolean } | null = null

async function sampleProject(filename = 'sample-curriculum.xlsx') {
  const f = await fx<{ rows: TagRow[] }>('tag-rows')
  return { filename, rows: structuredClone(f.rows), firstJob: '', rebuild: '', saved: false }
}

const LOSSES = ['Charts are not copied exactly into the tagged file']

async function decide(sent: TagDecision[]): Promise<TagDecisionResult> {
  const p = (project ??= await sampleProject())
  const warnings: string[] = []
  const unapplied: TagDecisionResult['unapplied'] = []
  const touched = new Set<TagRow>()
  let applied = 0
  for (const d of sent) {
    const row = p.rows.find((r) => r.unit_key === d.unit_key)
    const cell = row?.taxonomies[d.suite]
    if (!row || !cell || cell.base_fp !== d.base_fp) {
      warnings.push(`row ${row?.row_id ?? d.unit_key}/${d.suite} changed since the table was loaded; decision ignored (reload and decide again)`)
      unapplied.push({ unit_key: d.unit_key, suite: d.suite })
      continue
    }
    const alt = cell.alternatives.find((a) => a.index === d.alt_index)
    const known = d.action === 'use_my_tag' ? (await knownNodes()).find((n) => n.id === d.hint) : undefined
    const gap = d.action === 'mark_gap' || (d.action === 'approve' && !cell.tags.length)
    const tags = gap ? [] : alt ? [{ id: alt.id, label: alt.label }] : d.action === 'use_my_tag' ? [{ id: d.hint!, label: known?.pref_label ?? d.hint! }] : cell.tags
    row.taxonomies[d.suite] = {
      ...cell, tags, covers: {}, missing_skill: null, changed_by_you: true, base_fp: `${cell.base_fp}+`,
      verdict: gap ? 'human_gap' : 'human_accepted',
      status: gap ? 'Gap (you)' : d.action === 'approve' ? 'Accepted by you' : 'Changed by you',
    }
    touched.add(row)
    applied++
  }
  if (applied) {
    p.saved = true
    p.rebuild = newJob()
  }
  return { applied, warnings, unapplied, rows: structuredClone([...touched]), job: applied ? { id: p.rebuild, status: 'running', capability: 'tag' } : null }
}

/** The server's file sorting, roughly: enough for the sample screens. */
async function parseAttachment(url: string, body: Blob): Promise<AttachmentInfo> {
  const filename = new URLSearchParams(url.split('?')[1]).get('filename') ?? ''
  const table = (rows: number): AttachmentInfo => ({ filename, kind: 'table', rows, has_related_to: false, items: [], notes: [] })
  const list = (items: AttachmentInfo['items']): AttachmentInfo => ({ filename, kind: 'list', rows: items.length, has_related_to: items.some((i) => i.related_to?.length), items, notes: [] })
  if (/\.(xlsx|json)$/i.test(filename)) return table(8)
  if (!/\.(txt|csv)$/i.test(filename)) throw new ApiError(422, 'Upload a .txt, .csv, .xlsx or .json file.')
  const text = await readText(body)
  const [head, ...rest] = text.split(/\r?\n/).filter((l) => l.trim())
  const columns = (head ?? '').toLowerCase().split(',').map((c) => c.trim())
  if (/\.csv$/i.test(filename) && columns.includes('item')) {
    const [at, related] = [columns.indexOf('item'), columns.indexOf('related_to')]
    return list(rest.map((l) => l.split(',')).map((c) => ({ item: c[at], related_to: (c[related] ?? '').split(';').map((x) => x.trim()).filter(Boolean) })))
  }
  const lines = listItems(filename, text)
  if (!lines) return table(rest.length)
  if (!lines.length) throw new ApiError(422, 'There is nothing in this file.')
  return list(lines.map((item) => ({ item })))
}

async function tagRoutes(method: string, url: string, body: unknown): Promise<unknown> {
  const [path, query] = url.split('?')
  const q = new URLSearchParams(query)
  const [, , , , id, leaf, kind] = path.split('/')
  if (!id) {
    const filename = q.get('filename') ?? ''
    const ext = /\.(xlsx|csv|json)$/i.exec(filename)?.[1].toLowerCase() as TagUpload['kind'] | undefined
    if (!ext) throw new ApiError(415, 'Upload an .xlsx, .csv or .json file.')
    project = await sampleProject(filename)
    const out: TagUpload = {
      id: 'mocktag00001', filename, kind: ext, sheets: ext === 'xlsx' ? ['Outcomes'] : [], columns: ['ID', 'Module', 'Description', 'Hours'],
      rows: project.rows.length, losses: ext === 'xlsx' ? LOSSES : [], warnings: [], path: 'shared/mocktag00001',
    }
    return out
  }
  const p = (project ??= await sampleProject())
  if (method === 'POST' && leaf === 'decisions') return decide((body as { decisions: TagDecision[] }).decisions)
  if (leaf === 'rows') {
    const offset = Number(q.get('offset') ?? 0)
    const limit = Number(q.get('limit') ?? 100)
    const waiting = !!p.firstJob && jobRunning(p.firstJob)
    const rows = p.rows.slice(offset, offset + limit).map((r) => (waiting ? { ...r, taxonomies: {} } : r))
    return structuredClone({ id, filename: p.filename, suites: waiting ? [] : ['esco', 'onet'], total: p.rows.length, offset, limit, rows })
  }
  const stem = p.filename.replace(/\.[^.]*$/, '')
  const ext = p.filename.split('.').pop()!
  const names: [TagFileKind, string][] = [['original', p.filename], ['tagged', `${stem}-tagged.${ext}`], ['review', `${stem}-review.xlsx`], ['gaps', `${stem}-gaps.csv`]]
  if (kind) return new Blob([`Sample data: the ${kind} file of ${p.filename}\n`])
  const stale = p.saved && !!p.rebuild && jobRunning(p.rebuild)
  const out: TagFiles = {
    files: names
      .filter(([k]) => !(k === 'tagged' && ext === 'json') && (k === 'original' || !(p.firstJob && jobRunning(p.firstJob))))
      .map(([k, filename]) => ({ kind: k, filename, size: 5416, time: new Date().toISOString(), stale: k !== 'original' && stale, notes: k === 'tagged' && ext === 'xlsx' ? LOSSES : [] })),
    job_input: { path: `shared/${id}`, no_llm: true, suites: ['esco', 'onet'] },
  }
  return out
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

/** Sample data can be told to fail a path, to see each screen's error state. */
function failOnRequest(path: string) {
  let fail: string | null = null
  try {
    fail = localStorage.getItem('ta.mockFail')
  } catch {
    /* no storage: nothing to fail */
  }
  if (fail && path.startsWith(fail)) throw new ApiError(500, 'The server failed (sample).')
}

export async function mockResponse(method: string, path: string, body?: unknown): Promise<unknown> {
  const key = `${method} ${path}`
  failOnRequest(path)
  if (key === 'POST /v1/capabilities/discover/export') return new Blob(['sample workbook'])
  if (method === 'POST' && path.startsWith('/v1/capabilities/discover/parse')) return parseAttachment(path, body as Blob)
  if (path.startsWith('/v1/tag/projects')) return tagRoutes(method, path, body)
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
    llmMock = {
      ...cur,
      current: {
        provider: b.provider === 'none' ? 'none' : 'litellm',
        preset: b.provider,
        model,
        intent_model: b.intent_model ?? cur.current.intent_model ?? '',
        answer_model: b.answer_model ?? cur.current.answer_model ?? '',
        answer_mode: b.answer_mode ?? cur.current.answer_mode,
        reasoning: b.reasoning ?? cur.current.reasoning,
      },
      saved_file: true,
    }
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
  if (method === 'PUT' && /^\/v1\/sessions\/[^/]+\/title$/.test(path)) return { title: (body as { title: string }).title }
  if (key === 'POST /v1/jobs') {
    const id = newJob()
    // The first run of a project hides its tags until it ends.
    if (project && !project.firstJob) project.firstJob = id
    return mockJob(id)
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
