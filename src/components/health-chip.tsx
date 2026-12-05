import { useWorkspace } from '@/components/workspace'
import { useHealth } from '@/hooks/use-health'
import { cn } from '@/lib/utils'

/**
 * The one taxonomy status in the app: a dot and a count, read from /v1/health.
 * Green when all five answer, amber for a partial answer, red when the API is unreachable.
 */
export function HealthChip() {
  const { health, error, loading } = useHealth()
  const { openTaxonomies } = useWorkspace()
  const up = health?.suites.filter((s) => s.reachable).length ?? 0
  const total = 5
  const tone = error ? 'down' : loading ? 'wait' : up === total ? 'ok' : 'warn'
  const text = error ? 'offline' : loading ? 'checking' : up === total ? `${total} taxonomies` : `${up}/${total}`

  return (
    <button
      type="button"
      data-testid="health-chip"
      onClick={openTaxonomies}
      aria-label={error ? 'Taxonomies: offline. Open the Taxonomies sheet.' : `Taxonomies: ${up} of ${total} reachable. Open the Taxonomies sheet.`}
      className="flex shrink-0 items-center gap-1.5 rounded px-1 py-0.5 text-xs text-muted-foreground hover:text-foreground"
    >
      <span
        aria-hidden
        className={cn(
          'size-2 shrink-0 rounded-full',
          tone === 'ok' && 'bg-v-accepted',
          (tone === 'warn' || tone === 'wait') && 'bg-v-review',
          tone === 'down' && 'bg-v-gap',
        )}
      />
      <span className="truncate">{text}</span>
    </button>
  )
}
