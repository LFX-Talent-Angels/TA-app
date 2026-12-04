import { SuiteCheckboxes } from '@/components/suite-checkboxes'
import { useScope } from '@/lib/scope'
import { suiteLabel } from '@/lib/suites'

/**
 * The profile's default scope, stated once. The checkbox row is gone: an Advanced disclosure
 * allows a one-run override, which is what the old per-form rows did.
 */
export function ScopeControl({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const scope = useScope()
  const overridden = value.length !== scope.length || value.some((s) => !scope.includes(s))
  return (
    <div className="space-y-1 text-sm">
      <p className="text-muted-foreground">
        Taxonomies: {scope.length ? scope.map(suiteLabel).join(', ') : 'none'}{' '}
        <span className="text-xs">(your default scope)</span>
      </p>
      <details>
        <summary className="cursor-pointer select-none text-xs text-muted-foreground hover:text-foreground">
          Advanced: override for this run
        </summary>
        <div className="mt-2 space-y-2">
          <SuiteCheckboxes value={value} onChange={onChange} />
          {overridden && (
            <button type="button" className="text-xs underline underline-offset-2" onClick={() => onChange(scope)}>
              Use the default scope
            </button>
          )}
        </div>
      </details>
    </div>
  )
}
