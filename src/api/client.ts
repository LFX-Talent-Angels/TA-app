import { mockResponse } from './mock'
import { ApiError } from './errors'
import { getProfile } from './profile'
import { API_URL, getSettings, updateSettings } from './settings'
import type {
  AttachmentInfo, ChatRequest, ChatResponse, CommandInfo, Me, Profile, SessionInfo, DiscoverRequest, DiscoverResponse, HealthResponse, LlmSettings, LlmSettingsIn, JobState, Manifest, MapRequest, MapResponse,
  PathfindRequest, PathfindResponse, QueryRequest, QueryResponse, RoadmapRequest, RoadmapResponse, RunRequest,
  SessionCreated, SessionErased, SessionHistory, SuccessorsRequest, SuccessorsResponse, TagRequest,
  TagDecision, TagDecisionResult, TagFileKind, TagFiles, TagRows, TagUpload,
} from './types'

export { ApiError } from './errors'

interface Opts {
  /** Never answer from sample data: the call is about the user's own file or decisions. */
  noFallback?: boolean
  /** The response is a file. */
  blob?: boolean
}

async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, opts: Opts = {}): Promise<T> {
  const { mock } = getSettings()
  const fallback = !opts.noFallback && getSettings().fallback
  const raw = body instanceof Blob
  if (mock) return (await mockResponse(method, path, body)) as T
  let res: Response
  try {
    res = await fetch(API_URL + path, {
      method,
      signal,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }),
        ...(getProfile() ? { 'X-TA-User': getProfile() as string } : {}),
      },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    })
  } catch (err) {
    if (signal?.aborted) throw err
    if (fallback) {
      updateSettings({ usingFallback: true, mock: false })
      return (await mockResponse(method, path, body)) as T
    }
    throw new ApiError(0, `Cannot reach the API at ${API_URL}. Start it, or turn on sample data in Settings.`)
  }
  if (opts.blob && res.ok) return (await res.blob()) as T
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    if (res.ok) throw new ApiError(res.status, 'The API sent something that is not JSON.')
  }
  if (!res.ok) {
    const d = data as { detail?: unknown; error?: unknown } | null
    const msg = typeof d?.detail === 'string' ? d.detail : typeof d?.error === 'string' ? d.error : `HTTP ${res.status}`
    throw new ApiError(res.status, msg)
  }
  return data as T
}

const post = <T>(path: string, body: unknown, signal?: AbortSignal) => call<T>('POST', path, body, signal)
const enc = encodeURIComponent

export const api = {
  health: (signal?: AbortSignal) => call<HealthResponse>('GET', '/v1/health', undefined, signal),
  capabilities: () => call<Manifest>('GET', '/v1/capabilities'),

  // the terminal chat over HTTP: slash commands, compare, successors, pending yes/no, picks
  chat: (b: ChatRequest, signal?: AbortSignal) => post<ChatResponse>('/v1/chat', b, signal),
  chatTurns: (id: string) => call<{ text: string; response: ChatResponse }[]>('GET', `/v1/chat/${enc(id)}/turns`),
  cancelChat: (id: string) => post<{ cancelled: boolean }>(`/v1/chat/${enc(id)}/cancel`, undefined),
  chatCommands: () => call<CommandInfo[]>('GET', '/v1/chat/commands'),

  // model settings (403 unless the server allows them; keys are write-only)
  llmSettings: () => call<LlmSettings>('GET', '/v1/settings/llm'),
  testLlm: (b: LlmSettingsIn) => post<{ ok: boolean; message: string }>('/v1/settings/llm/test', b),
  saveLlm: (b: LlmSettingsIn) => call<LlmSettings>('PUT', '/v1/settings/llm', b),
  revertLlm: () => call<LlmSettings>('DELETE', '/v1/settings/llm'),

  // chat turns (older route; the Chat screen uses `chat`)
  query: (b: QueryRequest, signal?: AbortSignal) => post<QueryResponse>('/v1/query', b, signal),
  locate: (b: QueryRequest, signal?: AbortSignal) => post<QueryResponse>('/v1/capabilities/locate', b, signal),
  connect: (b: QueryRequest, signal?: AbortSignal) => post<QueryResponse>('/v1/capabilities/connect', b, signal),

  // deterministic capabilities (no model)
  map: (b: MapRequest, signal?: AbortSignal) => post<MapResponse>('/v1/capabilities/map', b, signal),
  pathfind: (b: PathfindRequest, signal?: AbortSignal) => post<PathfindResponse>('/v1/capabilities/pathfind', b, signal),
  roadmap: (b: RoadmapRequest, signal?: AbortSignal) => post<RoadmapResponse>('/v1/capabilities/roadmap', b, signal),
  successors: (b: SuccessorsRequest, signal?: AbortSignal) => post<SuccessorsResponse>('/v1/capabilities/successors', b, signal),
  discover: (b: DiscoverRequest, signal?: AbortSignal) => post<DiscoverResponse>('/v1/capabilities/discover', b, signal),

  // the same run as `discover`, as an Excel workbook
  discoverExport: (b: DiscoverRequest) => call<Blob>('POST', '/v1/capabilities/discover/export', b, undefined, { blob: true, noFallback: true }),

  // what an attached file is; the file is read and not kept
  parseAttachment: (file: File) => call<AttachmentInfo>('POST', `/v1/capabilities/discover/parse?filename=${enc(file.name)}`, file, undefined, { noFallback: true }),

  // jobs (starting needs TA_JOBS_ENABLED=1 on the server)
  startJob: (b: RunRequest<TagRequest> | RunRequest) => post<JobState>('/v1/jobs', b),
  jobStatus: (id: string, signal?: AbortSignal) => call<JobState>('GET', `/v1/jobs/${enc(id)}`, undefined, signal),
  cancelJob: (id: string) => post<JobState>(`/v1/jobs/${enc(id)}/cancel`, undefined),

  // tag projects (the server needs TA_JOBS_ENABLED=1); the first run is `startJob`.
  // Never from sample data when the API is down: sample rows would sit under the user's filename.
  uploadTag: (file: File) => call<TagUpload>('POST', `/v1/tag/projects?filename=${enc(file.name)}`, file, undefined, { noFallback: true }),
  tagRows: (id: string, offset = 0, limit = 500) => call<TagRows>('GET', `/v1/tag/projects/${enc(id)}/rows?offset=${offset}&limit=${limit}`, undefined, undefined, { noFallback: true }),
  tagDecide: (id: string, decisions: TagDecision[]) => call<TagDecisionResult>('POST', `/v1/tag/projects/${enc(id)}/decisions`, { decisions }, undefined, { noFallback: true }),
  tagFiles: (id: string) => call<TagFiles>('GET', `/v1/tag/projects/${enc(id)}/files`, undefined, undefined, { noFallback: true }),
  tagFile: (id: string, kind: TagFileKind) => call<Blob>('GET', `/v1/tag/projects/${enc(id)}/files/${kind}`, undefined, undefined, { blob: true, noFallback: true }),

  // profiles: 404 means the server is not in local mode (one shared memory)
  profiles: () => call<Profile[]>('GET', '/v1/profiles'),
  createProfile: (display_name: string) => post<Profile>('/v1/profiles', { display_name }),
  deleteProfile: (id: string, confirm: string) => call<{ id: string }>('DELETE', `/v1/profiles/${enc(id)}`, { confirm }),
  me: () => call<Me>('GET', '/v1/me'),
  forgetFact: (key: string) => call<{ forgotten: boolean }>('DELETE', `/v1/me/facts/${enc(key)}`),
  sessions: () => call<SessionInfo[]>('GET', '/v1/sessions'),

  // sessions
  createSession: () => post<SessionCreated>('/v1/sessions', undefined),
  sessionHistory: (id: string) => call<SessionHistory>('GET', `/v1/sessions/${enc(id)}/history`),
  /** Names a conversation that began with a file, which never passes through chat. */
  nameSession: (id: string, title: string) => call<{ title: string }>('PUT', `/v1/sessions/${enc(id)}/title`, { title }),
  eraseSession: (id: string) => call<SessionErased>('DELETE', `/v1/sessions/${enc(id)}`),
}
