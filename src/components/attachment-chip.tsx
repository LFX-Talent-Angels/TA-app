import { FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { AttachmentInfo, DiscoverItem } from '@/api/types'
import type { AttachAction } from '@/lib/tagging'

export interface Attachment {
  file: File
  /** Undefined while the server reads it. */
  info?: AttachmentInfo
  /** Why the file, or the last action on it, was refused. */
  error?: string
  /** Too long to map but still taggable: the lines tagging would send. */
  tagOnly?: DiscoverItem[]
}

function describe(a: Attachment): string {
  if (a.info) {
    const n = a.info.rows
    if (a.info.kind === 'table') return `table · ${n} ${n === 1 ? 'row' : 'rows'}`
    return `list · ${n} ${n === 1 ? 'item' : 'items'}${a.info.has_related_to ? ' · with your assumptions' : ''}`
  }
  if (a.tagOnly) return `list · ${a.tagOnly.length} lines`
  return a.error ? '' : 'reading…'
}

/** An attached file waits here for an instruction: nothing runs until one is given. */
export function AttachmentChip({ attachment, canTag, busy, onRun, onRemove }: {
  attachment: Attachment
  canTag: boolean
  busy: boolean
  onRun: (action: AttachAction) => void
  onRemove: () => void
}) {
  const { file, info, error, tagOnly } = attachment
  const list = info?.kind === 'list'
  const taggable = !!info || !!tagOnly
  const action = (what: AttachAction, label: string) => (
    <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-primary" disabled={busy} onClick={() => onRun(what)}>
      {label}
    </Button>
  )
  return (
    <div data-testid="attachment" className="space-y-1 rounded-[10px] border bg-card px-3 py-1.5 text-sm">
      <div className="flex items-center gap-2">
        <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate font-medium">{file.name}</span>
        <span role="status" className="shrink-0 text-xs text-muted-foreground">{describe(attachment)}</span>
        <button type="button" aria-label="Remove attachment" onClick={onRemove} className="ml-auto rounded p-1 text-muted-foreground hover:bg-muted">
          <X aria-hidden className="size-3.5" />
        </button>
      </div>
      {error && <p role="alert" className="border-l-2 border-destructive pl-2 text-xs">{error}</p>}
      {taggable && (
        <div className="-ml-2 flex flex-wrap items-center gap-x-1">
          {list && action('map', 'Map how these connect')}
          {list && info.has_related_to && action('assumptions', 'Check our assumptions')}
          {canTag && action('tag', 'Tag against taxonomies')}
          {!canTag && <span className="pl-2 text-xs text-muted-foreground">Tagging is off on this server (TA_JOBS_ENABLED=1).</span>}
        </div>
      )}
    </div>
  )
}
