// Hand-written TypeScript mirrors of the TA-agents wire models. Keep in sync with:
//   TA-agents/src/talent_angels/engine/outputs.py, contracts/models.py, api/schemas.py,
//   engine/inputs.py, engine/jobs.py, assistant/memo.py
// The engine routes (map, pathfind, roadmap, successors, discover) are `dict[str, Any]` in
// OpenAPI, so their shapes below follow the recorded real responses (src/fixtures/*.json) and
// the output_schema in GET /v1/capabilities. Later this file can be generated (ADR-0010 #3).

// --- contract (contracts/models.py) ---------------------------------------------------
export interface NodeRef {
  id: string
  suite: string
  source: string
  source_id: string
  kind: string
  pref_label: string
  alt_labels: string[]
  description: string | null
  facts: Record<string, string | number | boolean>
}
export interface EdgeRef {
  type: string
  suite: string
  source_node_id: string
  target_node_id: string
  properties: Record<string, unknown>
}
export interface EvidencePointer {
  suite: string
  pointer: string
}
export interface Route {
  node_ids: string[]
  edges: EdgeRef[]
  [k: string]: unknown
}
export interface AgentResult {
  capability: string
  suite: string
  nodes: NodeRef[]
  edges: EdgeRef[]
  evidence: EvidencePointer[]
  confidence: number | null
  /** e.g. "ambiguous", "not_found", "via_esco:chef" */
  warnings: string[]
  routes: Route[]
}

// --- edge: chat (api/schemas.py) ------------------------------------------------------
export interface QueryRequest {
  question: string
  suite?: string | null
  kind?: string | null
  session_id?: string | null
}
export interface UsageInfo {
  gen_ai: Record<string, unknown>
  cost_usd: Record<string, unknown>
  graph: { queries: number; total_ms: number }
  tools: { name: string; ms: number; ok: boolean; args: unknown }[]
}
export interface QueryResponse {
  run_id: string
  session_id: string
  capability: string
  plan: string[]
  suite: string
  suites: string[]
  result: AgentResult
  results: AgentResult[]
  /** Model-written text. Label it as such in the UI; only nodes/edges are taxonomy fact. */
  answer: string
  usage: UsageInfo
}
export interface SuiteHealth {
  name: string
  reachable: boolean
}
export interface HealthResponse {
  status: 'ok' | 'degraded' | string
  neo4j_reachable: boolean
  suites: SuiteHealth[]
  llm_provider: string
  llm_model: string
  llm_error: string | null
  /** Upload and tagging are on (TA_JOBS_ENABLED=1). */
  jobs_enabled?: boolean
  /** The server may call the model in a job: first runs and "Search again". */
  jobs_allow_model?: boolean
}
export interface SessionCreated {
  session_id: string
}
export interface SuiteMemo {
  suite: string
  capability: string
  node_ids: string[]
  node_labels: string[]
  node_count: number
  warnings: string[]
}
export interface TurnMemo {
  ts: string
  run_id: string
  question: string
  capability: string
  answer: string
  suites: SuiteMemo[]
}
export interface SessionHistory {
  session_id: string
  turns: TurnMemo[]
}
export interface SessionErased {
  session_id: string
  session_files_deleted: number
  history_deleted: boolean
}

// --- web chat (TA-agents api/chat.py, api/llm_settings.py) ---------------------------------
export interface ChatRequest {
  session_id?: string | null
  text: string
}
export interface ChatResponse {
  session_id: string
  /** Markdown, as the terminal prints it. */
  text: string
  kind: 'chat' | 'command' | 'capability'
  capability: string | null
  /** The engine's dict when a capability or slash command ran (map, discover, roadmap, successors). */
  output: Record<string, unknown> | null
  results: AgentResult[]
  pending_count: number
  /** What this reply asks for: a numbered pick, or a yes/no. */
  pending: 'choice' | 'confirm' | null
  bound_label: string | null
  source_note: string | null
  /** File names written under the server's TA home. */
  files: string[]
  usage: UsageInfo | null
  /** "login": open the key dialog. "model_pick": open the model dialog. */
  request: 'login' | 'model_pick' | null
  /** Quick replies to a clarifying question (up to 4 are shown). */
  clarify_options?: string[]
  /** True only when a model wrote the wording and it was kept. Older servers omit it. */
  model_written?: boolean
}
export interface CommandInfo {
  name: string
  args: string
  description: string
}
export interface LlmProvider {
  id: string
  label: string
  default_model: string
  model_hint: string
  key_env: string | null
  extras: { name: string; default: string }[]
}
export interface LlmSettings {
  enabled: true
  providers: LlmProvider[]
  current: { provider: string; preset: string; model: string; intent_model?: string; answer_model?: string; answer_mode: string; reasoning: boolean }
  /** Key names map to set/not set only; base URLs and versions also carry their value. */
  keys: Record<string, { set: boolean; source: 'shell' | 'llm.env' | '.env' | 'none'; value?: string }>
  llm_error: string | null
  saved_file: boolean
  warnings?: string[]
}
export interface LlmSettingsIn {
  provider: string
  model?: string
  /** Write-only. Leave out to keep the key already set. */
  key?: string | null
  extras?: Record<string, string>
  answer_mode?: string | null
  reasoning?: boolean | null
  intent_model?: string | null
  answer_model?: string | null
}

// --- profiles (TA-agents api/profiles.py; TA_AUTH_MODE=local) -----------------------------
export interface Profile {
  id: string
  display_name: string
  created_at: string
}
export interface Fact {
  key: string
  kind: 'goal' | 'current' | 'rejected' | 'other'
  text: string
}
export interface Me {
  profile: Profile
  facts: Fact[]
  sessions: number
  remembered_turns: number
}
export interface SessionInfo {
  id: string
  title: string
  updated_at: string
}

// --- engine inputs (engine/inputs.py) -------------------------------------------------
export interface LocateRequest {
  text: string
  kind?: string | null
  suite?: string | null
}
export interface PathfindRequest {
  from: string
  to: string
  suites?: string[] | null
}
export interface RoadmapRequest extends PathfindRequest {
  per_step?: number
}
export interface SuccessorsRequest {
  skill: string
  suites?: string[] | null
  depth?: number
  breadth?: number
  max_nodes?: number
}
/** Give either `start`, or both `route_from` and `route_to`. */
export interface MapRequest {
  start?: string | null
  route_from?: string | null
  route_to?: string | null
  suites?: string[] | null
  depth?: number
  breadth?: number | null
  kinds?: string[] | null
  max_nodes?: number
}
export interface DiscoverItem {
  item: string
  kind?: string | null
  related_to?: string[]
}
export interface DiscoverRequest {
  items: DiscoverItem[]
  suites?: string[] | null
  depth?: number
  breadth?: number
  kinds?: string[] | null
  max_nodes?: number
  /** A previous result's `resolved` block: skips resolution. */
  nodes?: Record<string, unknown>[] | null
  /** Your own match for an unclear item, as "item=node id". */
  picks?: string[]
}
export interface TagRequest {
  path: string
  no_llm?: boolean
  limit?: number | null
  rows?: string | null
  suites?: string[] | null
  depth?: 'leaves' | 'headings' | 'all' | null
  profile?: string | null
  refresh?: boolean
  fresh?: boolean
  workers?: number
}
export interface RunRequest<I = Record<string, unknown>> {
  capability: string
  input: I
}

// --- engine outputs (shapes of the recorded responses) --------------------------------
export interface NodeCite {
  id: string
  label: string
  kind?: string
  cite?: string
}
export interface Candidate {
  id: string
  label: string
  kind: string
  confidence?: number
  method?: string
  side?: string
}

export interface MapNode {
  id: string
  label: string
  kind: string
  level: number
  suite: string
  cite: string
  /** Route mode only. */
  on_route?: boolean | null
  /** Route mode only: the stop number on the route, counted from 0. */
  stop?: number | null
  confirmed_by?: string[] | null
}
export interface MapEdge {
  from_id: string
  to_id: string
  relation: string
  graph_edge: string
  strength: string | null
  suite: string | null
  source?: string | null
}
export interface MapSuiteInfo {
  /** mapped | ambiguous | not_found | not_searched | via_crosswalk | no_route | error */
  status: string
  start: { id: string; label: string } | null
  candidates: Candidate[]
  via: string | null
  nodes: number
  pruned: { node: string; considered: number; kept: number }[]
  warnings: string[]
  route?: { node_ids: string[]; score: number; reasons: string[] } | null
  side?: string | null
}
export interface MapResponse {
  query: string
  policy: string
  meaning: string
  depth: number
  breadth: number
  suites: Record<string, MapSuiteInfo>
  nodes: MapNode[]
  edges: MapEdge[]
  summary: {
    suites_mapped: number
    nodes: number
    edges: number
    crosswalk_links: number
    confirmed_nodes: number
  }
  warnings: string[]
}

export interface GapSkill {
  id: string
  label: string
}
export interface PathfindRoute {
  node_ids: string[]
  labels: string[]
  score: number | null
}
export interface LearningStep {
  step: number
  items: { label: string; stated: boolean }[]
  /** How many more items the step holds beyond those listed. */
  more: number
}
export interface PathfindSuite {
  /** ok | ambiguous | not_found | same_start_and_target | error:<Type> */
  status: string
  warnings: string[]
  /** Ambiguous only: which side (from | to) the candidates are for. */
  side?: string | null
  candidates?: GapSkill[] | null
  start?: GapSkill | null
  target?: GapSkill | null
  confidence?: number | null
  gap?: { essential: GapSkill[]; optional: GapSkill[]; software: GapSkill[] } | null
  gap_too_large?: boolean | null
  routes?: PathfindRoute[] | null
  learning_order?: LearningStep[] | null
}
export interface PathfindResponse {
  start: string
  target: string
  meaning: string
  suites: Record<string, PathfindSuite>
}

export interface RoadmapItem {
  suite: string
  id: string
  label: string
  kind: string
  cite: string
  step: number
  reasons: string[]
  stated_prerequisite: boolean
  levels: { from: number | null; to: number; jump: number; importance: number } | null
}
export interface RoadmapStep {
  step: number
  name: string
  items: RoadmapItem[]
  more: number
}
export interface SideCandidate {
  /** from | to | start */
  side: string
  id: string
  label: string
  kind: string
}
export interface Credentials {
  suite: string
  id: string
  label: string
  kind: string
  cite: string
  entry_education?: unknown
  work_experience?: unknown
  job_training?: unknown
}
export interface ZoneRef extends NodeCite {
  zone: number | null
}
export interface RoadmapResponse {
  policy: string
  meaning: string
  from: string
  to: string
  per_step: number
  suites: Record<
    string,
    {
      /** ok | ambiguous | not_found | no_order_data | error:<Type> */
      status: string
      start: NodeCite | null
      target: NodeCite | null
      candidates: SideCandidate[]
      items: number
      warnings: string[]
    }
  >
  steps: RoadmapStep[]
  credentials: Credentials[]
  job_zone: { from: ZoneRef | null; to: ZoneRef | null } | null
  warnings: string[]
}

/** `stated`: the taxonomy says so. `policy`: Talent Angels' own labelled rule. */
export interface SuccessorNode {
  id: string
  label: string
  kind: string
  cite: string
  depth: number
  reuse_level?: string | null
}
export interface SuccessorEdge {
  from_id: string
  to_id: string
  kind: 'stated' | 'policy'
  reason: string
}
/** Also what `predecessors` answers, with `direction: 'before'`. */
export interface SuccessorsResponse {
  direction?: 'before'
  policy: string
  meaning: string
  x: string
  depth: number
  breadth: number
  max_nodes: number
  suites: Record<
    string,
    {
      status: string
      start: { id: string; label: string } | null
      candidates: SideCandidate[]
      warnings: string[]
      nodes?: SuccessorNode[] | null
      edges?: SuccessorEdge[] | null
      pruned?: unknown[] | null
    }
  >
  warnings: string[]
}

export interface DiscoverCandidate {
  id: string
  label: string
  kind: string
  confidence: number | null
  method: string | null
}
export interface DiscoverSummary {
  items: number
  resolved_items: number
  not_in_any_taxonomy: number
  nodes: number
  edges: number
  links: number
  connectors: number
  broad_connectors: number
  routes: number
  route_pairs_skipped: number
  orphans: number
  clusters: number
  guesses: { confirmed: number; indirect: number; not_in_graph: number; unresolved: number }
}
export interface DiscoverResponse {
  policy: string
  map_policy: string
  route_policy: string
  meaning: string
  parameters: Record<string, unknown>
  versions: Record<string, string>
  input_notes: string[]
  items: {
    item: string
    kind: string | null
    related_to: string[]
    status: 'resolved' | 'unclear' | 'not_found'
    resolved_in: string[]
    unclear_in: string[]
    not_in_any_taxonomy: boolean
    connected: boolean
  }[]
  /** Pass back as `nodes` to skip resolution on the next run. */
  resolved: {
    item: string
    suite: string
    status: 'resolved' | 'unclear'
    id?: string | null
    label?: string | null
    kind?: string | null
    confidence?: number | null
    cite?: string | null
    candidates?: DiscoverCandidate[] | null
    /** The user chose this match; TA did not resolve it. */
    picked?: boolean | null
  }[]
  summary: DiscoverSummary
  suites: Record<string, { status: string }>
  links: { a: string; b: string; a_id: string; b_id: string; relation: string; graph_edge: string; strength: string | null; suite: string | null }[]
  connectors: {
    id: string
    label: string
    kind: string
    suite: string
    cite: string
    broad: boolean
    /** Reached only through tool edges; ranked after the rest. */
    tool_only: boolean
    item_count: number
    items: { item: string; level: number }[]
  }[]
  routes: { a: string; b: string; suite: string; edges: number; score: number | null; reasons: string[]; stops: { id: string; label: string; kind: string }[]; policy: string }[]
  orphans: { item: string; routes_fully_checked: boolean }[]
  clusters: { name: string; size: number; items: string[]; connectors: string[] }[]
  guesses: { item: string; related_to: string; verdict: 'confirmed' | 'indirect' | 'not_in_graph' | 'unresolved'; detail: string }[]
  /** Per taxonomy: items that need a pick (`unclear`) or were not found. */
  gaps: Record<string, { unclear: { item: string; candidates: DiscoverCandidate[] }[]; not_found: string[]; status: string }>
  nodes: { id: string; label: string; kind: string; suite: string; cite: string; items: string[] }[]
  edges: MapEdge[]
  warnings: string[]
}

// --- run / jobs (engine/registry.py, engine/jobs.py) ----------------------------------
export interface RunResult {
  status: string
  call?: unknown
  output: Record<string, unknown> | null
  warnings: string[]
  candidates: Record<string, unknown[]>
  error: string | null
  errors: Record<string, unknown>[]
}
export type JobStatus = 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted' | 'not_found'
export interface JobState {
  id: string
  capability: string
  status: JobStatus
  call: unknown
  pid: number
  started_at: string
  finished_at: string | null
  cancel_requested: boolean
  progress: string[]
  step: { label: string; done: number; total: number } | null
  result: RunResult | null
}

// --- tag projects (TA-agents api/tag_projects.py) -------------------------------------
export interface TagUpload {
  id: string
  filename: string
  kind: 'xlsx' | 'csv' | 'json'
  sheets: string[]
  columns: string[]
  rows: number
  /** What the copy with tag columns cannot keep. */
  losses: string[]
  warnings: string[]
  /** What `POST /v1/jobs` takes as `path`. */
  path: string
}
export type TagVerdict = 'accepted' | 'review' | 'adjacent' | 'gap' | 'human_accepted' | 'human_gap' | 'n/a' | 'unavailable' | 'error'
export interface TagRef {
  id: string
  label: string
}
export interface TagCell {
  verdict: TagVerdict
  /** The words to show: "Accepted", "Needs review", "Changed by you", ... */
  status: string
  tags: TagRef[]
  alternatives: (TagRef & { index: number })[]
  /** Tag id -> the part of the line it covers (partial verdicts). */
  covers: Record<string, string>
  missing_skill: string | null
  /** Send back with a decision: a stale one is refused. */
  base_fp: string
  changed_by_you: boolean
  retry_pending: boolean
}
export interface TagRow {
  row_id: string
  unit_key: string
  source_row: number | null
  text: string
  context: string[]
  /** Empty until the tag job ends. */
  taxonomies: Record<string, TagCell>
}
export interface TagRows {
  id: string
  filename: string
  suites: string[]
  total: number
  offset: number
  limit: number
  rows: TagRow[]
}
export type TagAction = 'approve' | 'use_alt' | 'mark_gap' | 'use_my_tag' | 'retry' | 'reject'
export interface TagDecision {
  unit_key: string
  suite: string
  action: TagAction
  base_fp: string
  alt_index?: number
  alt_ids?: string[]
  hint?: string
}
export interface TagDecisionResult {
  applied: number
  warnings: string[]
  unapplied: { unit_key: string; suite: string }[]
  /** The touched rows, as they are now. */
  rows: TagRow[]
  /** The rebuild of the download files, or null when nothing was applied. */
  job: { id: string; status: JobStatus; capability: string } | null
}
export type TagFileKind = 'original' | 'tagged' | 'review' | 'gaps'
export interface TagFile {
  kind: TagFileKind
  filename: string
  size: number
  time: string
  /** Older than the newest decision. */
  stale: boolean
  notes: string[]
}
export interface TagFiles {
  files: TagFile[]
  /** Starts the rebuild again; null before any answer. */
  job_input: Record<string, unknown> | null
}

// --- GET /v1/capabilities -------------------------------------------------------------
export interface Capability {
  name: string
  title: string
  question: string
  deterministic: boolean
  uses_model: boolean
  cost: string
  latency: string
  long_running: boolean
  policy: string | null
  notes: string
  aliases: Record<string, string>
  examples: Record<string, unknown>[]
  input_schema: Record<string, unknown>
  /** Present only in the live manifest. */
  output_schema?: Record<string, unknown>
}
export interface Manifest {
  engine: string
  version: string
  statuses: string[]
  capabilities: Capability[]
  [k: string]: unknown
}

// --- shared graph shape ---------------------------------------------------------------
export interface GraphEdge {
  source: string
  target: string
  label: string
  /** Map edges only: essential | optional | null. */
  strength?: string | null
  /** Successors edges only, e.g. "esco:essential-for". */
  reason?: string
}

/** What POST /v1/capabilities/discover/parse says an attached file is. */
export interface AttachmentInfo {
  filename: string
  /** `list`: roles, tasks and skills to map. `table`: rows for tagging. */
  kind: 'list' | 'table'
  rows: number
  has_related_to: boolean
  items: DiscoverItem[]
  notes: string[]
}
