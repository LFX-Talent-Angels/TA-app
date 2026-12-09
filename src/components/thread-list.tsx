import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import { Button } from '@/components/ui/button'
import { useAsync } from '@/hooks/use-async'
import { cn } from '@/lib/utils'

interface Props {
  current: string | null
  /** Changes when a turn finishes, so the list is read again. */
  refresh: number
  onOpen: (id: string | null) => void
}

/** The profile's past conversations, newest first. Only shown when the server keeps profiles. */
export function ThreadList({ current, refresh, onOpen }: Props) {
  const list = useAsync(() => api.sessions(), `threads|${refresh}`)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [gone, setGone] = useState<Set<string>>(new Set())
  const items = (list.data ?? []).filter((t) => !gone.has(t.id))

  async function remove(id: string) {
    await api.eraseSession(id).catch(() => undefined)
    setGone((g) => new Set(g).add(id))
    setConfirm(null)
    if (id === current) onOpen(null)
  }

  return (
    <nav aria-label="Your conversations" className="space-y-2 lg:sticky lg:top-20 lg:self-start">
      <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => onOpen(null)}>
        <Plus aria-hidden /> New conversation
      </Button>
      {list.loading && <p role="status" className="text-xs text-muted-foreground">Loading{'…'}</p>}
      {!list.loading && items.length === 0 && <p className="text-xs text-muted-foreground">Your conversations will show up here.</p>}
      <ul className="max-h-[60svh] space-y-0.5 overflow-auto">
        {items.map((t) => (
          <li key={t.id} className="group flex items-center gap-1">
            <button
              type="button"
              onClick={() => onOpen(t.id)}
              aria-current={t.id === current ? 'true' : undefined}
              className={cn('min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring', t.id === current && 'bg-accent font-medium')}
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
                className="rounded p-1 text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring group-hover:opacity-100"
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
