import { RefreshCw } from 'lucide-react'
import { API_URL, updateSettings, useSettings } from '@/api/settings'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ModelSettings } from '@/components/model-settings'
import { useProfiles } from '@/components/profile-gate'
import { useHealth } from '@/hooks/use-health'

function ToggleRow({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={`${id}-hint`} />
    </div>
  )
}

/** A settings section: a hairline, a serif heading, no box. */
function Section({ title, about, action, children }: { title: string; about: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t pt-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-serif text-[21px] font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{about}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Settings() {
  const { health, error, loading, refresh } = useHealth()
  const { mock, fallback, usingFallback } = useSettings()
  const { mode } = useProfiles()

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-serif text-[28px] font-semibold">Settings</h1>
        <p className="mt-2 text-muted-foreground">Connection status and how this app reaches the Talent Angels API.</p>
      </header>

      <Section
        title="Connection"
        about={<>Reported by the API at {mock ? 'sample data' : API_URL}/v1/health. Taxonomy status shows once, as the dot in the header.</>}
        action={
          <Button variant="ghost" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCw className={loading ? 'animate-spin' : undefined} aria-hidden /> Check again
          </Button>
        }
      >
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {health && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Model</dt>
            <dd data-testid="model-health">
              {health.llm_provider === 'none' ? 'No model configured.' : `${health.llm_provider} / ${health.llm_model}`}
              {health.llm_error && <span className="block text-destructive">{health.llm_error}</span>}
            </dd>
            <dt className="text-muted-foreground">Graph</dt>
            <dd data-testid="graph-health">{health.neo4j_reachable ? 'Connected' : 'Unreachable'}</dd>
          </dl>
        )}
      </Section>

      <Section title="Data source" about={<>API URL: <code className="rounded bg-muted px-1">{API_URL}</code> (set with VITE_TA_API_URL)</>}>
        <div className="divide-y">
          <ToggleRow id="mock" label="Use sample data" checked={mock}
            hint="Serve recorded API responses so every screen works without the backend."
            onChange={(v) => updateSettings({ mock: v })} />
          <ToggleRow id="fallback" label="Fall back to sample data when the API is down" checked={fallback}
            hint={usingFallback ? 'The API could not be reached, so sample data is showing now.' : 'Only used when a live call cannot reach the API.'}
            onChange={(v) => updateSettings({ fallback: v })} />
        </div>
      </Section>

      <Section
        title="Model"
        about={<>{mode === 'local' ? 'Your model: it is used for your conversations only, and other profiles keep theirs. ' : 'The model that phrases chat answers. '}Facts always come from the taxonomies.</>}
      >
        <ModelSettings />
      </Section>

      <p className="text-sm text-muted-foreground">
        {mode === 'local'
          ? 'Your model and key are saved in your own folder on the server and are never shown again.'
          : 'The model applies to the whole server, not to one user. Keys you enter here are written to the server\u2019s settings file and are never shown again.'}
      </p>
    </div>
  )
}
