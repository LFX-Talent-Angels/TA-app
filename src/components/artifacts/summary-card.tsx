import { ContactRound, GitFork, Map as MapIcon, Route, Waypoints } from 'lucide-react'
import type { DiscoverResponse, MapResponse, PathfindResponse, RoadmapResponse, SuccessorsResponse } from '@/api/types'
import { useWorkspace } from '@/components/workspace'
import { artifacts, useArtifacts, type Artifact } from '@/lib/artifacts'
import { fromMap, fromSuccessors, mergeGraph, type Graph } from '@/lib/graph'

const ICONS = {
  map: MapIcon,
  successors: GitFork,
  path: Route,
  discover: Waypoints,
  node: ContactRound,
} as const

/** The live "N nodes · M links"-style line under an artifact's title: cheap to compute from what
 *  is already on the artifact, no API call. */
function countsText(a: Artifact): string {
  if (a.kind === 'map') {
    const m = a.output as MapResponse | null
    if (!m) return 'No data yet.'
    const merged = a.expansions.reduce((g, batch) => mergeGraph(g, batch as unknown as Graph), fromMap(m))
    return `${merged.nodes.length} nodes · ${merged.edges.length} links${a.expansions.length ? ' (incl. expansion)' : ''}`
  }
  if (a.kind === 'successors') {
    const s = a.output as SuccessorsResponse | null
    if (!s) return 'No data yet.'
    const g = fromSuccessors(s)
    return `${g.nodes.length} skill${g.nodes.length === 1 ? '' : 's'}`
  }
  if (a.kind === 'path') {
    if (a.pathfind) {
      const p = a.pathfind as unknown as PathfindResponse
      const suites = Object.values(p.suites)
      const gap = suites.reduce((n, s) => n + (s.gap ? s.gap.essential.length + s.gap.optional.length : 0), 0)
      const routes = suites.reduce((n, s) => n + (s.routes?.length ?? 0), 0)
      return `gap ${gap} · routes ${routes}`
    }
    if (a.roadmap) {
      const r = a.roadmap as unknown as RoadmapResponse
      return `${r.steps.length} step${r.steps.length === 1 ? '' : 's'}`
    }
    return 'Pick a starting job and a target job.'
  }
  if (a.kind === 'discover') {
    if (!a.discover) return 'No data yet.'
    const d = a.discover.output as unknown as DiscoverResponse
    const base = `links ${d.summary.links} · connectors ${d.summary.connectors}`
    if (a.discover.before) {
      const before = a.discover.before as unknown as DiscoverResponse['summary']
      return `${base} (links ${before.links} \u2192 ${d.summary.links})`
    }
    return base
  }
  return 'Node card'
}

/**
 * The small card a turn or a composer context can show for an artifact already in the store:
 * an icon, the title, a live count line, and a click that brings it open and focused in the
 * canvas.
 */
export function SummaryCard({ id }: { id: string }) {
  const { openCanvas } = useWorkspace()
  const { all } = useArtifacts()
  const a = all.find((x) => x.id === id)
  if (!a) return null
  const Icon = ICONS[a.kind]
  return (
    <button
      type="button"
      data-testid="artifact-card"
      data-kind={a.kind}
      data-artifact-id={a.id}
      aria-label={`Open ${a.title} in the canvas`}
      onClick={() => {
        artifacts.activate(a.id)
        openCanvas({ focus: true })
      }}
      className="flex max-w-md items-center gap-3 rounded-lg border bg-card p-3 text-left text-sm hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{a.title}</span>
        <span className="block truncate text-muted-foreground">{countsText(a)}</span>
      </span>
      <span className="shrink-0 text-xs font-medium text-primary">Open in canvas</span>
    </button>
  )
}
