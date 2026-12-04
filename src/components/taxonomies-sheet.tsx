import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useWorkspace } from '@/components/workspace'
import { useHealth } from '@/hooks/use-health'
import { ALL_SUITES, setScope, useScope } from '@/lib/scope'
import { proposalUrl, TAXONOMIES, type Proposal } from '@/lib/taxonomies'

const EMPTY: Proposal = { name: '', url: '', publisher: '', license: '', gap: '', sample: '' }

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
}: {
  id: string
  label: string
  value: string
  onChange: (e: ChangeEvent<HTMLInputElement>) => void
  type?: string
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Input id={id} type={type} value={value} onChange={onChange} required autoComplete="off" />
    </div>
  )
}

/** Opens a prefilled issue in the taxonomy repository. No backend and no token. */
function ProposeForm() {
  const [fields, setFields] = useState<Proposal>(EMPTY)
  const set = (key: keyof Proposal) => (e: ChangeEvent<HTMLInputElement>) => setFields((f) => ({ ...f, [key]: e.target.value }))

  function submit(e: FormEvent) {
    e.preventDefault()
    window.open(proposalUrl(fields), '_blank', 'noopener,noreferrer')
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-t pt-4">
      <div>
        <h3 className="font-heading text-base font-medium">Propose a taxonomy</h3>
        <p className="text-sm text-muted-foreground">
          Opens a prefilled GitHub issue in a new tab. Licensing is reviewed before anything is loaded: Talent Angels takes a pointer, not a payload.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field id="propose-name" label="Name" value={fields.name} onChange={set('name')} />
        <Field id="propose-url" label="URL" type="url" value={fields.url} onChange={set('url')} />
        <Field id="propose-publisher" label="Publisher" value={fields.publisher} onChange={set('publisher')} />
        <Field id="propose-license" label="License" value={fields.license} onChange={set('license')} />
      </div>
      <Field id="propose-gap" label="Gap it fills" value={fields.gap} onChange={set('gap')} />
      <Field id="propose-sample" label="Sample data link" type="url" value={fields.sample} onChange={set('sample')} />
      <Button type="submit">Prepare GitHub issue</Button>
    </form>
  )
}

/** The five taxonomies, stated once: what each adds, its licence, live reachability, and the default scope. */
export function TaxonomiesSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { health } = useHealth()
  const scope = useScope()
  const { taxonomiesReturn } = useWorkspace()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85svh] overflow-y-auto sm:max-w-xl"
        data-testid="taxonomies-sheet"
        onCloseAutoFocus={(e) => {
          const el = taxonomiesReturn.current
          if (el?.isConnected) {
            e.preventDefault()
            el.focus()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Taxonomies</DialogTitle>
          <DialogDescription>The five sources Talent Angels reads. Reachability is live from /v1/health.</DialogDescription>
        </DialogHeader>

        <section aria-labelledby="scope-heading" className="space-y-2">
          <h3 id="scope-heading" className="font-heading text-base font-medium">Default scope</h3>
          <p className="text-sm text-muted-foreground">Used by every command. Each run can still override it under Advanced.</p>
          <ul className="space-y-2">
            {TAXONOMIES.map((t) => {
              const live = health?.suites.find((s) => s.name === t.id)
              return (
                <li key={t.id} className="rounded-lg border p-3">
                  <div className="flex items-start gap-2">
                    <input
                      id={`scope-${t.id}`}
                      type="checkbox"
                      className="mt-1 size-4 accent-primary"
                      checked={scope.includes(t.id)}
                      onChange={(e) => setScope(e.target.checked ? [...scope, t.id] : scope.filter((s) => s !== t.id))}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor={`scope-${t.id}`} className="font-medium">{t.name}</label>
                        <Badge variant={live?.reachable ? 'secondary' : 'outline'}>{live ? (live.reachable ? 'Reachable' : 'Offline') : 'Unknown'}</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{t.adds}</p>
                      <p className="text-xs text-muted-foreground">License: {t.license}</p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-muted-foreground">{scope.length} of {ALL_SUITES.length} in your default scope.</p>
        </section>

        <ProposeForm />
      </DialogContent>
    </Dialog>
  )
}
