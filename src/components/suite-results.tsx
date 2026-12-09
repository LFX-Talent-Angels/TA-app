import { useState } from 'react'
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

const SHOWN = 12

function Chips({ nodes, confidence }: { nodes: AgentResult['nodes']; confidence: number | null }) {
  const [all, setAll] = useState(false)
  const shown = all ? nodes : nodes.slice(0, SHOWN)
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((n) => (
        <NodeChip key={n.id} id={n.id} label={n.pref_label} kind={n.kind} suite={n.suite} confidence={nodes.length === 1 ? confidence : null} />
      ))}
      {nodes.length > SHOWN && (
        <button type="button" onClick={() => setAll((a) => !a)} className="rounded-full px-2 py-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          {all ? 'Show fewer' : `Show all ${nodes.length}`}
        </button>
      )}
    </div>
  )
}

/** Graph data from one or more taxonomies: chips per suite, a picker where the match is ambiguous. */
export function SuiteResults({ results, onPick, disabled }: Props) {
  return (
    <div className="space-y-3" data-testid="suite-results">
      {results.map((r) => {
        const ambiguous = r.warnings.includes('ambiguous')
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
              <Chips nodes={r.nodes} confidence={r.confidence} />
            ) : (
              <p className="text-sm text-muted-foreground">Nothing found in {suiteLabel(r.suite)}.</p>
            )}
          </section>
        )
      })}
    </div>
  )
}
