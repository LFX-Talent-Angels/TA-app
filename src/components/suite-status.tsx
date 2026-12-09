import { DisambiguationPicker, type Candidate } from '@/components/disambiguation-picker'
import { useWorkspace } from '@/components/workspace'
import { suiteLabel, warningLabels } from '@/lib/suites'

export interface SuiteState {
  status: string
  candidates?: { id: string; label: string; kind: string; side?: string }[] | null
  warnings?: string[]
  side?: string | null
}

interface Props {
  suites: Record<string, SuiteState>
  /** Called with the suite, the chosen candidate and the side it was for (route / path only). */
  onPick: (suite: string, c: Candidate, side?: string | null) => void
}

/** One sentence for the scope: what was searched, what was not, and a way to change it. */
export function SearchedLine({ statuses, onChange }: { statuses: Record<string, string>; onChange?: () => void }) {
  const { openTaxonomies } = useWorkspace()
  const names = (searched: boolean) => Object.keys(statuses).filter((k) => (statuses[k] !== 'not_searched') === searched).map(suiteLabel).join(', ')
  const yes = names(true)
  const no = names(false)
  return (
    <p className="text-[13px] text-muted-foreground" data-testid="searched-line">
      {yes ? `Searched ${yes}. ` : ''}{no ? `Not searched: ${no}. ` : ''}
      <button type="button" onClick={onChange ?? openTaxonomies} className="rounded underline underline-offset-2 hover:text-foreground">Change</button>
    </p>
  )
}

/** What happened in each taxonomy. Ambiguity goes to the shared picker; nothing is guessed. */
export function SuiteStatus({ suites, onPick, onChangeScope }: Props & { onChangeScope?: () => void }) {
  const unordered = Object.keys(suites).filter((k) => suites[k].status === 'no_order_data').map(suiteLabel)
  return (
    <section aria-label="Taxonomy status" className="space-y-3">
      <SearchedLine statuses={Object.fromEntries(Object.entries(suites).map(([k, s]) => [k, s.status]))} onChange={onChangeScope} />
      {Object.entries(suites).map(([name, s]) => {
        const notes = (s.warnings ?? []).filter((w) => !w.startsWith('start_is_id_of') && !w.startsWith('ranked:'))
        return (
          <div key={name} className="space-y-1.5">
            {s.status === 'ambiguous' && s.candidates?.length ? (
              <DisambiguationPicker
                title={suiteLabel(name)}
                candidates={s.candidates.map((c) => ({ ...c, suite: name }))}
                onPick={(c) => onPick(name, c, s.side ?? s.candidates?.find((x) => x.id === c.id)?.side)}
              />
            ) : null}
            {s.status === 'not_found' && <p className="text-sm text-muted-foreground">Nothing in {suiteLabel(name)} matches this.</p>}
            {warningLabels(notes).length > 0 && <p className="text-xs text-muted-foreground">{suiteLabel(name)}: {warningLabels(notes).join('; ')}</p>}
          </div>
        )
      })}
      {unordered.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {unordered.length === 1 ? `${unordered[0]} has` : `${unordered.slice(0, -1).join(', ')} and ${unordered.at(-1)} have`} no order data, so nothing is shown for {unordered.length === 1 ? 'it' : 'them'}.
        </p>
      )}
    </section>
  )
}
