import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Loader2, Search as SearchIcon } from 'lucide-react'
import { api } from '@/api/client'
import type { QueryResponse } from '@/api/types'
import { SuiteResults } from '@/components/suite-results'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { nodeHref } from '@/lib/suites'

export function Search() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; data?: QueryResponse; error?: string }>({ status: 'idle' })

  async function run(e: FormEvent) {
    e.preventDefault()
    const text = q.trim()
    if (!text) return
    setState({ status: 'loading' })
    try {
      setState({ status: 'done', data: await api.locate({ question: text }) })
    } catch (err) {
      setState({ status: 'error', error: err instanceof Error ? err.message : 'Search failed.' })
    }
  }

  const results = state.data ? (state.data.results.length ? state.data.results : [state.data.result]) : []

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <h1 className="text-3xl font-semibold">Search</h1>
        <p className="mt-2 text-muted-foreground">Find a job or skill in every taxonomy. Open a result for its card. Ctrl K searches from anywhere.</p>
      </header>
      <form onSubmit={run} className="flex gap-2">
        <label htmlFor="search-q" className="sr-only">Job or skill</label>
        <Input id="search-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. chef, data analyst, SQL…" autoComplete="off" maxLength={1000} />
        <Button type="submit" disabled={state.status === 'loading' || !q.trim()}>
          {state.status === 'loading' ? <Loader2 className="animate-spin" aria-hidden /> : <SearchIcon aria-hidden />} Search
        </Button>
      </form>
      {state.status === 'error' && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state.status === 'done' && (
        <SuiteResults results={results} onPick={(c) => void navigate(nodeHref(c.id))} />
      )}
    </div>
  )
}
