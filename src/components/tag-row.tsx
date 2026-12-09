import { useState, type FormEvent, type ReactNode } from 'react'
import { api } from '@/api/client'
import type { TagCell, TagRef, TagRow } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { suiteLabel } from '@/lib/suites'
import { cellKey, cellStatus, editFor, type Choice, type Edit, type Staging } from '@/lib/tagging'
import { cn } from '@/lib/utils'

type Mark = 'accepted' | 'review' | 'partial' | 'gap' | 'you'

function markOf(cell: TagCell, edit?: Edit): Mark | null {
  if (edit) return 'you'
  if (cell.verdict === 'n/a') return null
  if (cell.changed_by_you || cell.verdict.startsWith('human_')) return 'you'
  if (cell.verdict === 'accepted') return 'accepted'
  if (cell.verdict === 'adjacent') return 'partial'
  if (cell.verdict === 'gap') return 'gap'
  return 'review'
}

/** The verdict as a shape and a colour; the words beside it always say it too. */
function VerdictMark({ kind }: { kind: Mark | null }) {
  return (
    <svg viewBox="0 0 12 12" className="mt-1 size-3 shrink-0" aria-hidden>
      {kind === 'accepted' && <circle cx="6" cy="6" r="5" className="fill-v-accepted" />}
      {kind === 'review' && <circle cx="6" cy="6" r="4.2" fill="none" strokeWidth="1.6" className="stroke-v-review" />}
      {kind === 'partial' && (<><circle cx="6" cy="6" r="4.2" fill="none" strokeWidth="1.6" className="stroke-v-partial" /><path d="M6 1.8a4.2 4.2 0 0 1 0 8.4z" className="fill-v-partial" /></>)}
      {kind === 'gap' && <path d="M2.5 6h7" strokeWidth="2.2" strokeLinecap="round" className="stroke-v-gap" />}
      {kind === 'you' && <rect x="1.5" y="1.5" width="9" height="9" rx="1.5" className="fill-foreground" />}
    </svg>
  )
}

function statusLine(cell: TagCell, edit?: Edit): string {
  if (edit) return `Unsaved: ${edit.status}`
  const covers = Object.values(cell.covers).filter(Boolean).join('; ')
  const alts = cell.verdict === 'review' ? cell.alternatives.length : 0
  return [
    cellStatus(cell),
    covers && `: covers ${covers}`,
    cell.missing_skill && `; missing ${cell.missing_skill}`,
    alts > 0 && `, ${alts} ${alts === 1 ? 'alternative' : 'alternatives'}`,
    cell.retry_pending && '. Search again pending',
  ].filter(Boolean).join('')
}

function Option({ children, note, mark, onClick }: { children: ReactNode; note?: string; mark: Mark; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted">
      <VerdictMark kind={mark} />
      <span className="min-w-0 flex-1">{children}</span>
      {note && <small className="shrink-0 text-xs text-muted-foreground">{note}</small>}
    </button>
  )
}

/** Search this taxonomy for a tag of your own. */
function MyTag({ suite, onPick }: { suite: string; onPick: (tag: TagRef) => void }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<TagRef[] | null>(null)
  const [note, setNote] = useState('')

  async function search(e: FormEvent) {
    e.preventDefault()
    const question = q.trim()
    if (!question) return
    setNote('Searching…')
    setFound(null)
    try {
      const r = await api.locate({ question, suite })
      setFound(r.result.nodes.slice(0, 6).map((n) => ({ id: n.id, label: n.pref_label })))
      setNote('')
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'The search failed.')
    }
  }

  return (
    <form onSubmit={(e) => void search(e)} className="space-y-1">
      <div className="flex items-center gap-1.5">
        <Input value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Use my tag: search ${suiteLabel(suite)}`} placeholder={`Use my tag: search ${suiteLabel(suite)}`} autoComplete="off" spellCheck={false} maxLength={200} className="h-8 min-w-0 flex-1" />
        <Button type="submit" size="sm" variant="ghost" disabled={!q.trim()}>Search</Button>
      </div>
      <p role="status" className={cn('px-2 text-xs text-muted-foreground', !note && found?.length !== 0 && 'sr-only')}>{note || (found?.length === 0 ? 'No match.' : '')}</p>
      {found?.map((t) => <Option key={t.id} mark="you" onClick={() => onPick(t)}>{t.label}</Option>)}
    </form>
  )
}

function CellEditor({ row, suite, allowModel, onChoose }: { row: TagRow; suite: string; allowModel: boolean; onChoose: (c: Choice) => void }) {
  const cell = row.taxonomies[suite]
  const [hint, setHint] = useState('')
  const accept = editFor(row, suite, { action: 'approve' })
  return (
    <>
      <p className="text-xs text-muted-foreground">{suiteLabel(suite)}, row {row.row_id}</p>
      <p className="mb-2 mt-0.5 font-serif text-[15px] leading-snug">{row.text}</p>
      {cell.verdict === 'n/a' ? (
        <p className="text-muted-foreground">This taxonomy has no record of this kind of row, so there is nothing to decide.</p>
      ) : (
        <>
          {accept && (accept.tags.length
            ? <Option mark="accepted" note="proposed" onClick={() => onChoose({ action: 'approve' })}>Accept <b>{accept.tags.map((t) => t.label).join('; ')}</b></Option>
            : <Option mark="gap" note="proposed" onClick={() => onChoose({ action: 'approve' })}>Accept that nothing fits</Option>)}
          {cell.alternatives.map((a) => (
            <Option key={a.id} mark="accepted" note={`alternative ${a.index}`} onClick={() => onChoose({ action: 'use_alt', index: a.index })}>{a.label}</Option>
          ))}
          {editFor(row, suite, { action: 'mark_gap' }) && <Option mark="gap" onClick={() => onChoose({ action: 'mark_gap' })}>Mark as gap</Option>}
          <div className="my-2 border-t pt-2">
            <MyTag suite={suite} onPick={(tag) => onChoose({ action: 'use_my_tag', tag })} />
          </div>
          <div className="space-y-1.5 border-t pt-2">
            <div className="flex items-center gap-1.5">
              <Input value={hint} onChange={(e) => setHint(e.target.value)} disabled={!allowModel} aria-label="Hint for searching again (optional)" placeholder="Hint (optional)" maxLength={500} className="h-8 min-w-0 flex-1" />
              <Button type="button" size="sm" variant="ghost" disabled={!allowModel} aria-describedby={allowModel ? undefined : 'why-no-retry'} onClick={() => onChoose({ action: 'search', hint })}>Search again</Button>
            </div>
            {!allowModel && <p id="why-no-retry" className="px-2 text-xs text-muted-foreground">Needs the model. This server has not allowed model runs.</p>}
          </div>
        </>
      )}
    </>
  )
}

interface Props {
  row: TagRow
  /** Position in the shown page, for j and k. */
  index: number
  suites: string[]
  staging: Staging
  /** The taxonomy whose editor is open on this row. */
  open: string | null
  onOpen: (suite: string | null) => void
  onChoose: (suite: string, choice: Choice) => void
  allowModel: boolean
}

export function TagRowView({ row, index, suites, staging, open, onOpen, onChoose, allowModel }: Props) {
  return (
    <tr className="border-b align-top focus-within:bg-muted/60">
      <th scope="row" className="w-11 py-2.5 pl-5 pr-3 text-left text-[13px] font-normal text-muted-foreground">{row.row_id}</th>
      {/* While the job runs there are no tag columns, and the text takes the width. */}
      <td className={cn('min-w-52 px-3 py-2 font-serif text-[15px] leading-snug', suites.length > 0 && 'w-2/5')}>
        {row.text}
        {row.context.length > 0 && <span className="block font-sans text-xs text-muted-foreground">{row.context.join(' › ')}</span>}
      </td>
      {suites.map((suite) => {
        const cell = row.taxonomies[suite]
        if (!cell) return <td key={suite} className="px-3 py-2 text-xs text-muted-foreground">Not tagged</td>
        const key = cellKey(row.unit_key, suite)
        const edit = staging.edits[key]
        const refused = staging.refused[key]
        const tags = (edit ?? cell).tags.map((t) => t.label)
        const status = statusLine(cell, edit)
        return (
          <td key={suite} className="min-w-44 px-1.5 py-1">
            <Popover open={open === suite} onOpenChange={(o) => onOpen(o ? suite : null)}>
              <PopoverTrigger
                data-cell
                data-r={index}
                data-suite={suite}
                data-staged={edit ? '' : undefined}
                aria-label={`${suiteLabel(suite)} tag for row ${row.row_id}: ${tags.join('; ') || 'no tag'}, ${status}${refused ? `. Not saved: ${refused}` : ''}. Change`}
                className={cn('flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left hover:bg-muted', edit && 'bg-staged shadow-[inset_2px_0_0_var(--foreground)] hover:bg-staged')}
              >
                <VerdictMark kind={markOf(cell, edit)} />
                <span className="min-w-0">
                  {tags.length ? tags.map((t, i) => <span key={i} className="block">{t}</span>) : <span className="block text-muted-foreground">No tag</span>}
                  <span className="block text-xs text-muted-foreground">{status}</span>
                  {refused && <span className="block text-xs text-destructive">Not saved: {refused}</span>}
                </span>
              </PopoverTrigger>
              <PopoverContent className="w-80">
                <CellEditor row={row} suite={suite} allowModel={allowModel} onChoose={(c) => onChoose(suite, c)} />
              </PopoverContent>
            </Popover>
          </td>
        )
      })}
    </tr>
  )
}
