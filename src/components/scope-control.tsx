import { SuiteCheckboxes } from '@/components/suite-checkboxes'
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
