import { useEffect, useRef, useState } from 'react'
import { Command as CommandIcon, Search } from 'lucide-react'
import { api } from '@/api/client'
import type { AgentResult } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { useWorkspace } from '@/components/workspace'
import { artifacts } from '@/lib/artifacts'
import { suiteLabel, warningLabel } from '@/lib/suites'

type Found = { status: 'idle' } | { status: 'loading'; q: string } | { status: 'error'; q: string; error: string } | { status: 'done'; q: string; results: AgentResult[] }

/**
 * Ctrl/Cmd K. Typing does not call anything: Enter runs one locate call over every taxonomy and
 * the results open the node card. It is a search affordance, not navigation.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found>({ status: 'idle' })
  const ctl = useRef<AbortController | null>(null)
  const { openCanvas } = useWorkspace()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const change = (v: string) => {
    ctl.current?.abort()
    setText(v)
    setFound({ status: 'idle' })
  }

  const close = (o: boolean) => {
    setOpen(o)
    if (!o) change('')
  }

  /** A node result opens as a canvas tab, not a page: search is a way to inspect a node in place. */
  const openNode = (id: string, label: string) => {
    close(false)
    artifacts.openNode(id, label)
    openCanvas({ focus: true })
  }

  async function search() {
    const q = text.trim()
    if (!q) return
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    setFound({ status: 'loading', q })
    try {
      const r = await api.locate({ question: q }, c.signal)
      if (!c.signal.aborted) setFound({ status: 'done', q, results: r.results.length ? r.results : [r.result] })
    } catch (e) {
      if (!c.signal.aborted) setFound({ status: 'error', q, error: e instanceof Error ? e.message : 'Search failed.' })
    }
  }

  const showResults = found.status === 'done'

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-label="Search taxonomies" className="gap-2 text-muted-foreground">
        <Search className="size-4" aria-hidden />
        <span className="hidden sm:inline">Search taxonomies</span>
        <kbd className="hidden items-center gap-0.5 rounded border bg-muted px-1.5 text-[11px] sm:flex">
          <CommandIcon className="size-3" aria-hidden />K
        </kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={close} title="Search taxonomies" description="Type a job or skill and press Enter to search every taxonomy">
        <Command shouldFilter={!showResults}>
          <CommandInput value={text} onValueChange={change} placeholder="Search a job or skill in every taxonomy" aria-label="Search taxonomies" />
          <CommandList>
            {!showResults && (
              <>
                <CommandEmpty>Press Enter to search the taxonomies.</CommandEmpty>
                {text.trim() ? (
                  <CommandGroup heading="Taxonomies">
                    <CommandItem forceMount value={`search ${text}`} onSelect={() => void search()}>
                      <Search aria-hidden />
                      {found.status === 'loading' ? `Searching for “${found.q}”…` : `Search taxonomies for “${text.trim()}”`}
                    </CommandItem>
                  </CommandGroup>
                ) : (
                  <p className="px-3 py-6 text-center text-sm text-muted-foreground">Type a job or skill to search every taxonomy.</p>
                )}
                {found.status === 'error' && <p role="alert" className="px-3 py-2 text-sm text-destructive">{found.error}</p>}
              </>
            )}
            {showResults &&
              found.results.map((r) => (
                <CommandGroup
                  key={r.suite}
                  heading={`${suiteLabel(r.suite)}${r.warnings.length ? ` · ${r.warnings.map(warningLabel).join(', ')}` : ''}`}
                >
                  {r.nodes.length === 0 && <CommandItem disabled value={`none-${r.suite}`}>Nothing found in {suiteLabel(r.suite)}</CommandItem>}
                  {r.nodes.map((n) => (
                    <CommandItem key={n.id} value={n.id} onSelect={() => openNode(n.id, n.pref_label)}>
                      <span className="font-medium">{n.pref_label}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {n.kind}
                        {r.nodes.length === 1 && typeof r.confidence === 'number' ? ` · ${Math.round(r.confidence * 100)}%` : ''}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
