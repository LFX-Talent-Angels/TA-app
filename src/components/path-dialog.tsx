import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useWorkspace } from '@/components/workspace'
import { ALL_SUITES } from '@/lib/scope'
import { suiteLabel } from '@/lib/suites'

/** "Find a path": a start, an end and (optionally) one taxonomy. It only builds the chat question. */
export function PathDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { requestComposer } = useWorkspace()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [suite, setSuite] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    e.stopPropagation() // the dialog is portalled out of the composer form, but React still bubbles to it
    if (!from.trim() || !to.trim()) return
    onOpenChange(false)
    requestComposer(`path from ${from.trim()} to ${to.trim()}${suite ? ` in ${suiteLabel(suite)}` : ''}`, true)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Find a path</DialogTitle>
          <DialogDescription>Pick a start and an end. The path comes from the taxonomy graph, and nothing is made up.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <label className="block space-y-1 text-sm font-medium">
            Start
            <Input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="a job or skill, e.g. data analyst" maxLength={200} autoFocus />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            End
            <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="a job or skill, e.g. data scientist" maxLength={200} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            Taxonomy
            <select value={suite} onChange={(e) => setSuite(e.target.value)} className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-base">
              <option value="">All taxonomies</option>
              {ALL_SUITES.map((s) => <option key={s} value={s}>{suiteLabel(s)}</option>)}
            </select>
          </label>
          <p className="text-xs text-muted-foreground">If a name matches several jobs, you will be asked to choose one.</p>
          <Button type="submit" disabled={!from.trim() || !to.trim()}>Find path</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
