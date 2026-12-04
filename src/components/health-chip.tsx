import { useSettings } from '@/api/settings'
import { useHealth } from '@/hooks/use-health'
import { cn } from '@/lib/utils'

export function HealthChip() {
  const { health, error, loading } = useHealth()
  const { mock, usingFallback } = useSettings()
  const sample = mock || usingFallback

  const up = health?.suites.filter((s) => s.reachable).length ?? 0
  const total = health?.suites.length ?? 0
  const tone = error ? 'down' : loading ? 'wait' : health?.status === 'ok' ? 'ok' : 'warn'
  const text = error
    ? 'API unreachable'
    : loading
      ? 'Checking connection'
      : `${up}/${total} taxonomies · ${health?.llm_provider === 'none' ? 'no model' : `${health?.llm_provider} ${health?.llm_model}`.trim()}`

  return (
    <div
      role="status"
      data-testid="health-chip"
      className="flex min-w-0 items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground"
    >
      <span
        aria-hidden
        className={cn('size-2 shrink-0 rounded-full', {
          'bg-kind-software': tone === 'ok',
          'bg-beacon': tone === 'warn' || tone === 'wait',
          'bg-destructive': tone === 'down',
        })}
      />
      <span className="truncate">{text}</span>
      {sample && <span className="shrink-0 rounded-full bg-beacon/25 px-2 text-foreground">sample data</span>}
    </div>
  )
}
