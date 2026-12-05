import { ExternalLink } from 'lucide-react'
import { NodeLink } from '@/components/node-link'
import { suiteLabel } from '@/lib/suites'

export interface Candidate {
  id: string
  label: string
  kind: string
  suite?: string
  confidence?: number | null
}

interface Props {
  candidates: Candidate[]
  onPick: (c: Candidate) => void
  /** Names the group for screen readers, e.g. "BLS". */
  title?: string
  disabled?: boolean
  /** Marks the candidate already chosen, for screens where picks are collected before a re-run. */
  selectedId?: string
  /** Overrides the heading. */
  heading?: string
}

/**
 * "Which one do you mean?" Talent Angels never guesses: when a name matches several nodes, the
 * user picks one. Not tied to any screen; the caller decides what a pick does.
 */
export function DisambiguationPicker({ candidates, onPick, title, disabled, selectedId, heading }: Props) {
  return (
    <div role="group" aria-label={`Which one do you mean?${title ? ` ${title}` : ''}`} className="rounded-lg border border-beacon/60 bg-beacon/10 p-3">
      <p className="text-sm font-medium">{heading ?? 'Which one do you mean?'}</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {candidates.map((c) => (
          <li key={c.id} className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled}
              aria-pressed={selectedId === undefined ? undefined : c.id === selectedId}
              onClick={() => onPick(c)}
              className="flex min-w-0 flex-1 items-baseline gap-2 rounded-md border bg-card px-3 py-1.5 text-left text-sm transition-colors hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 aria-pressed:border-primary aria-pressed:bg-accent"
            >
              <span className="truncate font-medium">{c.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {c.kind}
                {c.suite ? ` · ${suiteLabel(c.suite)}` : ''}
                {typeof c.confidence === 'number' ? ` · ${Math.round(c.confidence * 100)}%` : ''}
              </span>
            </button>
            <NodeLink id={c.id} label={c.label} aria-label={`Open the card for ${c.label}`} className="rounded-md p-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
              <ExternalLink className="size-4" aria-hidden />
            </NodeLink>
          </li>
        ))}
      </ul>
    </div>
  )
}
