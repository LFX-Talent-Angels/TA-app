import { useSettings } from '@/api/settings'
import { Button } from '@/components/ui/button'
import { useHealth } from '@/hooks/use-health'

/** One plain message, with the fix, when the engine or the graph is down. */
export function ServiceBanner() {
  const { health, error, loading, refresh } = useHealth()
  const { mock } = useSettings()
  if (mock || loading) return null
  const fix = error
    ? { problem: 'The Talent Angels engine is not answering.', run: 'scripts/start-web.sh' }
    : health && !health.neo4j_reachable
      ? { problem: 'The graph database is not reachable.', run: 'docker restart ta-neo4j' }
      : null
  if (!fix) return null
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-l-2 border-l-destructive px-3 py-2 text-sm">
      <p className="min-w-0 flex-1">
        {fix.problem} In a terminal run <code className="rounded bg-muted px-1">{fix.run}</code>, wait a moment, then try again. More help: GUIDE.md.
      </p>
      <Button size="sm" variant="outline" onClick={refresh}>Try again</Button>
    </div>
  )
}
