// Recorded real responses (src/fixtures) served in mock mode. Most answer the same way whatever
// the request, so every screen works without the backend. The exceptions, all for demos:
//  - a question that is a node id (a "pick") returns that one node, built from the fixtures;
//  - a question containing "chef" returns the recorded multi-taxonomy locate;
//  - map with a `start` id returns the recorded neighbourhood re-rooted on that id (SAMPLE
//    neighbours, not that node's real ones).
import type { DiscoverRequest, MapRequest, MapResponse, NodeRef, QueryRequest, QueryResponse } from './types'

const MOCK_SESSION = 'mock-session'
const ID = /^[a-z]+:[a-z]+:\S+$/i

// Loaded on demand so the fixtures stay out of the main bundle.
const fx = async <T = unknown>(name: string) => ((await import(`../fixtures/${name}.json`)) as { default: T }).default

const upper = (s: string) => ({ esco: 'ESCO', onet: 'O*NET', sfia: 'SFIA', bls: 'BLS', jobtech: 'JobTech' })[s] ?? s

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

export async function mockResponse(method: string, path: string, body?: unknown): Promise<unknown> {
  const key = `${method} ${path}`
  if (key === 'GET /v1/health') return fx('health')
  if (key === 'GET /v1/capabilities') return fx('manifest')
  if (key === 'POST /v1/query' || key === 'POST /v1/capabilities/locate' || key === 'POST /v1/capabilities/connect') {
    const text = ((body as QueryRequest | undefined)?.question ?? '').trim()
    if (ID.test(text)) return pickedNode(text)
    return fx(/chef/i.test(text) ? 'locate' : 'query')
  }
  if (key === 'POST /v1/capabilities/map') {
    const map = await fx<MapResponse>('map')
    const start = (body as MapRequest | undefined)?.start
    if (!start || !ID.test(start)) return map
    return JSON.parse(JSON.stringify(map).replaceAll(map.nodes[0].id, start))
  }
  if (key === 'POST /v1/capabilities/pathfind') return fx('pathfind')
  if (key === 'POST /v1/capabilities/roadmap') return fx('roadmap')
  if (key === 'POST /v1/capabilities/successors') return fx('successors')
  if (key === 'POST /v1/capabilities/discover') {
    return fx((body as DiscoverRequest | undefined)?.picks?.length ? 'disc-picked' : 'disc-plain')
  }
  if (key === 'POST /v1/sessions') return { session_id: MOCK_SESSION }
  if (key === 'POST /v1/jobs') return fx('job')
  if (method === 'GET' && path.startsWith('/v1/jobs/')) return fx('job')
  if (method === 'POST' && path.endsWith('/cancel')) return { ...(await fx<object>('job')), status: 'cancelled', cancel_requested: true }
  if (method === 'GET' && path.endsWith('/history')) return { session_id: MOCK_SESSION, turns: [] }
  if (method === 'DELETE' && path.startsWith('/v1/sessions/')) {
    return { session_id: path.split('/')[3], session_files_deleted: 0, history_deleted: true }
  }
  throw new Error(`no fixture for ${key}`)
}
