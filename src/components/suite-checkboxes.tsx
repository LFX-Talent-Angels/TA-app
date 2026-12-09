import { ALL_SUITES } from '@/lib/scope'
import { suiteLabel } from '@/lib/suites'

/** Which taxonomies to search. All checked means "no filter". */
export function SuiteCheckboxes({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <legend className="mb-1 text-sm font-medium">Taxonomies</legend>
      {ALL_SUITES.map((s) => (
        <label key={s} className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={value.includes(s)}
            onChange={(e) => onChange(e.target.checked ? [...value, s] : value.filter((x) => x !== s))}
          />
          {suiteLabel(s)}
        </label>
      ))}
    </fieldset>
  )
}
