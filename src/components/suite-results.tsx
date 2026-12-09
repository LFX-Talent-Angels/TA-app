import { Badge } from '@/components/ui/badge'
import { DisambiguationPicker, type Candidate } from '@/components/disambiguation-picker'
import { NodeChip } from '@/components/node-chip'
import { suiteLabel, warningLabel } from '@/lib/suites'
import type { AgentResult } from '@/api/types'

interface Props {
  results: AgentResult[]
  onPick: (c: Candidate) => void
  disabled?: boolean
}

/** Graph data from one or more taxonomies: chips per suite, a picker where the match is ambiguous. */
export function SuiteResults({ results, onPick, disabled }: Props) {
  return (
    <div className="space-y-3" data-testid="suite-results">
      {results.map((r) => {
        const ambiguous = r.warnings.includes('ambiguous')
        const single = r.nodes.length === 1
        return (
          <section key={r.suite} aria-label={suiteLabel(r.suite)} className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-sm font-semibold">{suiteLabel(r.suite)}</h2>
              {r.warnings.map((w) => (
                <Badge key={w} variant={w === 'ambiguous' ? 'default' : 'secondary'}>{warningLabel(w)}</Badge>
              ))}
            </div>
            {ambiguous && r.nodes.length > 0 ? (
              <DisambiguationPicker
                title={suiteLabel(r.suite)}
                disabled={disabled}
                onPick={onPick}
                candidates={r.nodes.map((n) => ({ id: n.id, label: n.pref_label, kind: n.kind, suite: n.suite }))}
              />
            ) : r.nodes.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {r.nodes.map((n) => (
                  <NodeChip key={n.id} id={n.id} label={n.pref_label} kind={n.kind} suite={n.suite} confidence={single ? r.confidence : null} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing found in {suiteLabel(r.suite)}.</p>
            )}
          </section>
        )
      })}
    </div>
  )
}
