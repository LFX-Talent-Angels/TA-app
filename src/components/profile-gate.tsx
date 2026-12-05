import { createContext, use, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { api, ApiError } from '@/api/client'
import { setProfile, useProfile } from '@/api/profile'
import { useSettings } from '@/api/settings'
import type { Profile } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAsync } from '@/hooks/use-async'
import { cn } from '@/lib/utils'

interface Profiles {
  /** "local": the server keeps one memory per profile. "none": one shared memory, no profiles. */
  mode: 'none' | 'local'
  profiles: Profile[]
  current: Profile | null
  refresh: () => void
}

const Ctx = createContext<Profiles>({ mode: 'none', profiles: [], current: null, refresh: () => undefined })
export const useProfiles = () => use(Ctx)

export const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase()

export function Avatar({ name, className = '' }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted font-semibold text-foreground', className)}>
      {initial(name)}
    </span>
  )
}

function Picker({ profiles, refresh }: { profiles: Profile[]; refresh: () => void }) {
  const [adding, setAdding] = useState(profiles.length === 0)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setError(null)
    try {
      const p = await api.createProfile(name.trim())
      refresh()
      setProfile(p.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the profile.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-svh max-w-xl flex-col justify-center px-6 py-12">
      <h1 className="text-balance text-3xl font-semibold md:text-4xl">Who&rsquo;s using Talent Angels?</h1>
      <p className="mt-3 text-muted-foreground">Each profile keeps its own conversations and memory on this server. There is no password: pick yours.</p>
      <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Profiles">
        {profiles.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setProfile(p.id)} className="flex w-full flex-col items-center gap-2 rounded-lg border bg-card p-4 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring">
              <Avatar name={p.display_name} className="size-14 text-xl" />
              <span className="max-w-full truncate font-medium">{p.display_name}</span>
            </button>
          </li>
        ))}
        <li>
          <button type="button" onClick={() => setAdding(true)} className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-muted-foreground hover:border-primary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            <span className="inline-flex size-14 items-center justify-center rounded-full border border-dashed"><Plus aria-hidden /></span>
            Add profile
          </button>
        </li>
      </ul>
      {adding && (
        <form onSubmit={(e) => void add(e)} className="mt-6 flex gap-2">
          <label htmlFor="new-profile" className="sr-only">Name for the new profile</label>
          <Input id="new-profile" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name…" autoComplete="off" maxLength={60} />
          <Button type="submit" disabled={busy || !name.trim()}>{busy && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />} Add</Button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </main>
  )
}

/**
 * In `local` mode (the server keeps a memory per profile) nothing shows until a profile is chosen.
 * A server that answers 404 on /v1/profiles has one shared memory, and the app opens at once.
 */
export function ProfileGate({ children }: { children: ReactNode }) {
  const { mock, fallback } = useSettings()
  const chosen = useProfile()
  const [tick, setTick] = useState(0)
  const list = useAsync((): Promise<Profile[]> => api.profiles(), `${mock}|${fallback}|${tick}`)
  const none = list.error !== undefined && /TA_AUTH_MODE|404|not found/i.test(list.error)

  const value = useMemo<Profiles>(() => {
    const profiles = list.data ?? []
    return {
      mode: list.data ? 'local' : 'none',
      profiles,
      current: profiles.find((p) => p.id === chosen) ?? null,
      refresh: () => setTick((t) => t + 1),
    }
  }, [list.data, chosen])

  if (list.loading) return <p role="status" className="p-8 text-muted-foreground">Loading{'…'}</p>
  if (none) return <Ctx value={value}>{children}</Ctx>
  if (list.error)
    return (
      <div role="alert" className="mx-auto max-w-xl space-y-3 p-8">
        <p>{list.error}</p>
        <p className="text-sm text-muted-foreground">To start everything, run <code className="rounded bg-muted px-1">scripts/start-web.sh</code> in a terminal, wait a moment, then retry. More help: GUIDE.md.</p>
        <Button variant="outline" onClick={list.retry}>Retry</Button>
      </div>
    )
  if (!value.current) return <Picker profiles={value.profiles} refresh={value.refresh} />
  return <Ctx value={value}>{children}</Ctx>
}

export { ApiError }
