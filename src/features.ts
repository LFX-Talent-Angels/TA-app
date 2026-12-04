import { Compass, MessageSquare, Search, Waypoints, Route, GitFork, ClipboardList, Tags, Settings, type LucideIcon } from 'lucide-react'

export interface Feature {
  path: string
  title: string
  icon: LucideIcon
  /** What the screen does, in the user's words. */
  blurb: string
  /** Endpoints it will use. */
  api: string
  built: boolean
}

export const home: Feature = {
  path: '/', title: 'Home', icon: Compass, built: true, api: 'none',
  blurb: 'Where to start: every way into the skills and jobs map.',
}

export const features: Feature[] = [
  { path: '/chat', title: 'Chat', icon: MessageSquare, built: false, api: 'POST /v1/query, /v1/sessions',
    blurb: 'Ask anything about jobs and skills. Answers cite the taxonomy nodes they come from, and any model-written text is labelled. Continue a conversation or erase it.' },
  { path: '/search', title: 'Search', icon: Search, built: false, api: 'POST /v1/capabilities/locate, /connect',
    blurb: 'Find a job or skill in each taxonomy, with a confidence for every match. Open a node card for its source, published facts such as wage and outlook, and direct links.' },
  { path: '/map', title: 'Map', icon: Waypoints, built: false, api: 'POST /v1/capabilities/map',
    blurb: 'Explore what surrounds a skill or job as a graph. Click a node to expand its neighbourhood.' },
  { path: '/path', title: 'Path', icon: Route, built: false, api: 'POST /v1/capabilities/pathfind, /roadmap, /map',
    blurb: 'Pick a job to start from and one to reach. See the skill gap (essential, optional, software), the routes between them, and a learning order, with an option to show the route on the map.' },
  { path: '/next', title: 'What comes next', icon: GitFork, built: false, api: 'POST /v1/capabilities/successors',
    blurb: 'Pick a skill and see what it leads to, as a tree. Edges the taxonomy states are shown apart from Talent Angels’ own policy edges.' },
  { path: '/market', title: 'Market list', icon: ClipboardList, built: false, api: 'POST /v1/capabilities/discover',
    blurb: 'Paste or upload a list of roles, tasks and skills. See how they connect: links, shared connectors, clusters, gaps and items found in no taxonomy. Pick a match for unclear items and run again.' },
  { path: '/tagging', title: 'Tagging', icon: Tags, built: false, api: 'POST /v1/jobs, GET /v1/jobs/{id}, POST /v1/jobs/{id}/cancel',
    blurb: 'Run a batch tag job over documents, follow its progress and cancel it. The server must have jobs enabled.' },
  { path: '/settings', title: 'Settings', icon: Settings, built: true, api: 'GET /v1/health',
    blurb: 'See whether each taxonomy and the model are connected, and choose how this app reaches the API.' },
]
