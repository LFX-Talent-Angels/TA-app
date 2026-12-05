import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import { Button } from '@/components/ui/button'
import { useProfiles } from '@/components/profile-gate'
import { useAsync } from '@/hooks/use-async'
import { artifacts } from '@/lib/artifacts'
import { cn } from '@/lib/utils'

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
  const [gone, setGone] = useState<Set<string>>(new Set())
  const q = filter.trim().toLowerCase()
  const items = (list.data ?? []).filter((t) => !gone.has(t.id) && (!q || t.title.toLowerCase().includes(q)))

  async function remove(id: string) {
    await api.eraseSession(id).catch(() => undefined)
    artifacts.forgetSession(id)
    setGone((g) => new Set(g).add(id))
    setConfirm(null)
    if (id === current) onOpen(null)
  }

  return (
    <nav aria-label="Your conversations" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
      {list.loading && <p role="status" className="px-2 py-1 text-xs text-muted-foreground">Loading{'…'}</p>}
      {!list.loading && items.length === 0 && (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          {q ? 'No conversation matches that filter.' : 'Your conversations will show up here.'}
        </p>
      )}
      <ul className="space-y-0.5">
        {items.map((t) => (
          <li key={t.id} className="group flex items-center gap-1">
            <button
              type="button"
              onClick={() => onOpen(t.id)}
              aria-current={t.id === current ? 'page' : undefined}
              className={cn(
                'min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-sidebar-ring',
                t.id === current && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
              )}
            >
              {t.title}
            </button>
            {confirm === t.id ? (
              <Button size="xs" variant="destructive" onClick={() => void remove(t.id)}>Delete?</Button>
            ) : (
              <button
                type="button"
                aria-label={`Delete conversation: ${t.title}`}
                onClick={() => setConfirm(t.id)}
                onBlur={() => setConfirm((c) => (c === t.id ? null : c))}
                className="rounded p-1 text-sidebar-foreground/60 opacity-0 hover:text-sidebar-foreground focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-sidebar-ring group-hover:opacity-100"
              >
                <Trash2 className="size-3.5" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}
