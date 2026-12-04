import { DisambiguationPicker, type Candidate } from '@/components/disambiguation-picker'
import { Badge } from '@/components/ui/badge'
import { statusLabel, suiteLabel, warningLabel } from '@/lib/suites'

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
  /** What to say when a taxonomy has no data for this question. */
  noDataText: string
}

/** One line per taxonomy: what happened there. Ambiguity goes to the shared picker; nothing is guessed. */
export function SuiteStatus({ suites, onPick, noDataText }: Props) {
  return (
    <section aria-label="Taxonomy status" className="space-y-3">
      <ul className="flex flex-wrap gap-1.5">
        {Object.entries(suites).map(([name, s]) => (
          <li key={name}>
            <Badge variant={s.status === 'ambiguous' ? 'default' : s.status === 'mapped' || s.status === 'ok' ? 'secondary' : 'outline'}>
              {suiteLabel(name)}: {statusLabel(s.status)}
            </Badge>
          </li>
        ))}
      </ul>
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
            {s.status === 'no_order_data' && <p className="text-sm text-muted-foreground">{suiteLabel(name)}: {noDataText}</p>}
            {notes.length > 0 && <p className="text-xs text-muted-foreground">{suiteLabel(name)}: {notes.map(warningLabel).join('; ')}</p>}
          </div>
        )
      })}
    </section>
  )
}
