import { useState } from 'react'
import { SuiteCheckboxes } from '@/components/suite-checkboxes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useScope } from '@/lib/scope'

/** The taxonomies for one run, starting from the profile's default scope. */
export function ScopeControl({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const scope = useScope()
  const overridden = value.length !== scope.length || value.some((s) => !scope.includes(s))
  return (
    <div className="space-y-2 text-sm">
      <SuiteCheckboxes value={value} onChange={onChange} />
      {overridden && (
        <button type="button" className="text-xs underline underline-offset-2" onClick={() => onChange(scope)}>
          Use the default scope
        </button>
      )}
    </div>
  )
}

interface WalkProps {
  /** Names the form, e.g. "Re-run market list". */
  label: string
  depth?: number
  breadth?: number
  note?: string
  busy?: boolean
  onRun: (depth: number, breadth: number) => void
}

/** Depth and breadth for running a graph again. */
export function WalkForm({ label, depth: d = 2, breadth: b = 4, note, busy, onRun }: WalkProps) {
  const [depth, setDepth] = useState(String(d))
  const [breadth, setBreadth] = useState(String(b))
  return (
    <form aria-label={label} className="space-y-3" onSubmit={(e) => { e.preventDefault(); onRun(Number(depth), Number(breadth)) }}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col text-xs text-muted-foreground">Depth<Input type="number" min={1} max={4} required value={depth} onChange={(e) => setDepth(e.target.value)} className="mt-1 h-8 w-20" /></label>
        <label className="flex flex-col text-xs text-muted-foreground">Breadth<Input type="number" min={1} max={10} required value={breadth} onChange={(e) => setBreadth(e.target.value)} className="mt-1 h-8 w-20" /></label>
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      <Button type="submit" size="sm" disabled={busy}>Re-run</Button>
    </form>
  )
}
