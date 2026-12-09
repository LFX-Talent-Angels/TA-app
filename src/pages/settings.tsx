import { RefreshCw } from 'lucide-react'
import { API_URL, updateSettings, useSettings } from '@/api/settings'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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

export function Settings() {
  const { health, error, loading, refresh } = useHealth()
  const { mock, fallback, usingFallback } = useSettings()
  const { mode } = useProfiles()

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold">Settings</h1>
        <p className="mt-2 text-muted-foreground">Connection status and how this app reaches the Talent Angels API.</p>
      </header>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="font-heading text-lg">Connection</CardTitle>
            <CardDescription>Reported by the API at {mock ? 'sample data' : API_URL}/v1/health.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCw className={loading ? 'animate-spin' : undefined} aria-hidden /> Check again
          </Button>
        </CardHeader>
        <CardContent>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {health && (
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm font-medium">Taxonomies</dt>
                <dd>
                  <ul className="mt-2 flex flex-wrap gap-2" data-testid="suite-health">
                    {health.suites.map((s) => (
                      <li key={s.name}>
                        <Badge variant={s.reachable ? 'secondary' : 'destructive'}>
                          {s.name}: {s.reachable ? 'connected' : 'unreachable'}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium">Model</dt>
                <dd className="mt-2 text-sm" data-testid="model-health">
                  {health.llm_provider === 'none' ? 'No model configured.' : `${health.llm_provider} / ${health.llm_model}`}
                  {health.llm_error && <span className="block text-destructive">{health.llm_error}</span>}
                </dd>
              </div>
            </dl>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-lg">Data source</CardTitle>
          <CardDescription>API URL: <code className="rounded bg-muted px-1">{API_URL}</code> (set with VITE_TA_API_URL)</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          <ToggleRow id="mock" label="Use sample data" checked={mock}
            hint="Serve recorded API responses so every screen works without the backend."
            onChange={(v) => updateSettings({ mock: v })} />
          <ToggleRow id="fallback" label="Fall back to sample data when the API is down" checked={fallback}
            hint={usingFallback ? 'The API could not be reached, so sample data is showing now.' : 'Only used when a live call cannot reach the API.'}
            onChange={(v) => updateSettings({ fallback: v })} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-lg">Model</CardTitle>
          <CardDescription>
            {mode === 'local' ? 'Your model: it is used for your conversations only, and other profiles keep theirs. ' : 'The model that phrases chat answers. '}
            Facts always come from the taxonomies.
          </CardDescription>
        </CardHeader>
        <CardContent><ModelSettings /></CardContent>
      </Card>

      <p className="text-sm text-muted-foreground">
        {mode === 'local'
          ? 'Your model and key are saved in your own folder on the server and are never shown again.'
          : 'The model applies to the whole server, not to one user. Keys you enter here are written to the server\u2019s settings file and are never shown again.'}
      </p>
    </div>
  )
}
