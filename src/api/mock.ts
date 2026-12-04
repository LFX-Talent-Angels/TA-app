// Recorded real responses (src/fixtures) served in mock mode. They answer the same way
// whatever the request, so every screen works without the backend.
import type { DiscoverRequest } from './types'

const MOCK_SESSION = 'mock-session'

// Loaded on demand so the fixtures stay out of the main bundle.
const fx = async (name: string) => ((await import(`../fixtures/${name}.json`)) as { default: unknown }).default

export async function mockResponse(method: string, path: string, body?: unknown): Promise<unknown> {
  const key = `${method} ${path}`
  if (key === 'GET /v1/health') return fx('health')
  if (key === 'GET /v1/capabilities') return fx('manifest')
  if (key === 'POST /v1/query' || key === 'POST /v1/capabilities/connect') return fx('query')
  if (key === 'POST /v1/capabilities/locate') return fx('locate')
  if (key === 'POST /v1/capabilities/map') return fx('map')
  if (key === 'POST /v1/capabilities/pathfind') return fx('pathfind')
  if (key === 'POST /v1/capabilities/roadmap') return fx('roadmap')
  if (key === 'POST /v1/capabilities/successors') return fx('successors')
  if (key === 'POST /v1/capabilities/discover') {
    return fx((body as DiscoverRequest | undefined)?.picks?.length ? 'disc-picked' : 'disc-plain')
  }
  if (key === 'POST /v1/sessions') return { session_id: MOCK_SESSION }
  if (key === 'POST /v1/jobs') return fx('job')
  if (method === 'GET' && path.startsWith('/v1/jobs/')) return fx('job')
  if (method === 'POST' && path.endsWith('/cancel')) return { ...(await fx('job') as object), status: 'cancelled', cancel_requested: true }
  if (method === 'GET' && path.endsWith('/history')) return { session_id: MOCK_SESSION, turns: [] }
  if (method === 'DELETE' && path.startsWith('/v1/sessions/')) {
    return { session_id: path.split('/')[3], session_files_deleted: 0, history_deleted: true }
  }
  throw new Error(`no fixture for ${key}`)
}
