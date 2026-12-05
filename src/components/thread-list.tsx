import { useState } from 'react'
import { MessageSquare, Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import { Button } from '@/components/ui/button'
import { useProfiles } from '@/components/profile-gate'
import { useAsync } from '@/hooks/use-async'
import { artifacts } from '@/lib/artifacts'
import { threadTitle } from '@/lib/suites'
import { cn, RAIL_ITEM } from '@/lib/utils'

interface Props {
  /** The conversation in the URL, highlighted in the list. */
  current: string | null
  /** Case-insensitive filter on the title. */
  filter: string
  /** Changes when a turn finishes, so the list is read again. */
  refresh: number
  onOpen: (id: string | null) => void
}

/** The profile's past conversations, newest first. Only when the server keeps profiles. */
export function ThreadList({ current, filter, refresh, onOpen }: Props) {
  const { mode, current: profile } = useProfiles()
  const list = useAsync(() => (mode === 'local' ? api.sessions() : Promise.resolve([])), `threads|${mode}|${profile?.id}|${refresh}`)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [today] = useState(() => new Date().toDateString())
  const [gone, setGone] = useState<Set<string>>(new Set())
  const q = filter.trim().toLowerCase()
  const items = (list.data ?? []).filter((t) => !gone.has(t.id) && (!q || threadTitle(t.title).toLowerCase().includes(q) || t.title.toLowerCase().includes(q)))

  async function remove(id: string) {
    await api.eraseSession(id).catch(() => undefined)
    artifacts.forgetSession(id)
    setGone((g) => new Set(g).add(id))
    setConfirm(null)
    if (id === current) onOpen(null)
  }

  const groups = [
    ['Today', items.filter((t) => new Date(t.updated_at).toDateString() === today)],
    ['Earlier', items.filter((t) => new Date(t.updated_at).toDateString() !== today)],
  ] as const

  return (
    <nav aria-label="Your conversations" className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
      {list.loading && <p role="status" className="px-2 py-1 text-xs text-muted-foreground max-xl:sr-only">Loading{'…'}</p>}
      {!list.loading && items.length === 0 && (
        <p className="px-2 py-3 text-xs text-muted-foreground max-xl:sr-only">
          {q ? 'No conversation matches that filter.' : 'Your conversations will show up here.'}
        </p>
      )}
      {groups.map(([heading, group]) => group.length > 0 && (
        <section key={heading} aria-label={heading}>
          <h2 className="px-2 pb-1 pt-3 text-xs font-medium text-muted-foreground max-xl:sr-only">{heading}</h2>
          <ul className="space-y-0.5">
            {group.map((t) => (
              <li key={t.id} className="group flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpen(t.id)}
                  title={t.title}
                  aria-current={t.id === current ? 'page' : undefined}
                  className={cn(RAIL_ITEM, 'flex-1', t.id === current && 'rounded-l-none font-medium text-foreground shadow-[inset_2px_0_0_var(--foreground)]')}
                >
                  <MessageSquare className="size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 truncate max-xl:sr-only">{threadTitle(t.title)}</span>
                </button>
                {confirm === t.id ? (
                  <Button size="xs" variant="destructive" className="max-xl:hidden" onClick={() => void remove(t.id)}>Delete?</Button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Delete conversation: ${threadTitle(t.title)}`}
                    onClick={() => setConfirm(t.id)}
                    onBlur={() => setConfirm((c) => (c === t.id ? null : c))}
                    className={cn('rounded p-1 text-muted-foreground hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-xl:hidden', t.id !== current && 'opacity-0')}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}
