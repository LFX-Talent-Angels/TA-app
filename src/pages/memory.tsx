import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '@/api/client'
import { setProfile } from '@/api/profile'
import { useProfiles } from '@/components/profile-gate'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useWorkspace } from '@/components/workspace'
import { useAsync } from '@/hooks/use-async'
import { artifacts } from '@/lib/artifacts'
import { threadTitle } from '@/lib/suites'

export function MemoryPage() {
  const { mode, current, refresh } = useProfiles()
  const { refreshThreads } = useWorkspace()
  const me = useAsync(() => api.me(), `me|${current?.id}`)
  const threads = useAsync(() => api.sessions(), `sessions|${current?.id}`)
  const [gone, setGone] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [erasing, setErasing] = useState(false)
  const [typed, setTyped] = useState('')

  if (mode !== 'local') {
    return (
      <div className="max-w-xl space-y-2">
        <h1 className="font-serif text-[28px] font-semibold">Your memory</h1>
        <p className="text-muted-foreground">This server keeps one shared memory, so there are no profiles. The operator can turn them on with TA_AUTH_MODE=local.</p>
      </div>
    )
  }

  async function forget(key: string) {
    setError(null)
    try {
      await api.forgetFact(key)
      setGone((g) => new Set(g).add(key))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not forget that.')
    }
  }

  async function removeThread(id: string) {
    setError(null)
    try {
      await api.eraseSession(id)
      artifacts.forgetSession(id)
      refreshThreads()
      setGone((g) => new Set(g).add(id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete that conversation.')
    }
  }

  async function eraseAll() {
    if (!current) return
    try {
      await api.deleteProfile(current.id, typed)
      artifacts.forgetProfile(current.id)
      setErasing(false)
      setProfile(null)
      refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not erase the profile.')
    }
  }

  const facts = (me.data?.facts ?? []).filter((f) => !gone.has(f.key))
  const sessions = (threads.data ?? []).filter((t) => !gone.has(t.id))

  return (
    <div className="max-w-3xl space-y-10">
      <header>
        <h1 className="font-serif text-[28px] font-semibold">Your memory</h1>
        <p className="mt-2 text-muted-foreground">
          What Talent Angels remembers about {current?.display_name ?? 'you'}. It is stored on this server, in a folder that belongs to this profile alone; other profiles cannot see it.
        </p>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <section aria-label="Facts" className="space-y-3">
        <h2 className="font-serif text-[21px] font-semibold">What you have told it</h2>
        {me.loading ? <p role="status" className="text-sm text-muted-foreground">Loading{'…'}</p> : facts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet. Say &ldquo;I&rsquo;m a data analyst&rdquo; in Chat and pick the match, and it will be remembered here.</p>
        ) : (
          <ul className="divide-y border-y">
            {facts.map((f) => (
              <li key={f.key} className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-sm">{f.text}</span>
                <Button size="sm" variant="ghost" aria-label={`Forget: ${f.text}`} onClick={() => void forget(f.key)}>Forget</Button>
              </li>
            ))}
          </ul>
        )}
        {me.data && <p className="text-xs text-muted-foreground">{me.data.remembered_turns} remembered turns across {me.data.sessions} conversations.</p>}
      </section>

      <section aria-label="Conversations" className="space-y-3">
        <h2 className="font-serif text-[21px] font-semibold">Your conversations</h2>
        {sessions.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
          <ul className="divide-y border-y">
            {sessions.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-4 py-2.5">
                <Link to={`/c/${encodeURIComponent(t.id)}`} className="min-w-0 truncate text-sm hover:underline">{threadTitle(t.title)}</Link>
                <Button size="sm" variant="ghost" aria-label={`Delete conversation: ${threadTitle(t.title)}`} onClick={() => void removeThread(t.id)}>Delete</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Erase everything" className="space-y-3 border-t pt-5">
        <h2 className="font-serif text-[21px] font-semibold">Erase everything</h2>
        <p className="text-sm text-muted-foreground">Deletes this profile: its facts, conversations, history and model settings. It cannot be undone.</p>
        <Button variant="destructive" onClick={() => { setTyped(''); setErasing(true) }}>Erase everything</Button>
      </section>

      <Dialog open={erasing} onOpenChange={setErasing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Erase this profile?</DialogTitle>
            <DialogDescription>Type <strong>{current?.id}</strong> to confirm.</DialogDescription>
          </DialogHeader>
          <label htmlFor="erase-confirm" className="sr-only">Type the profile id to confirm</label>
          <Input id="erase-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setErasing(false)}>Keep it</Button>
            <Button variant="destructive" disabled={typed !== current?.id} onClick={() => void eraseAll()}>Erase everything</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
