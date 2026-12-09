import { useState, type ReactNode } from 'react'
import { DiscoverPanel } from '@/components/artifacts/discover-panel'
import { MapPanel } from '@/components/artifacts/map-panel'
import { NodeCardPanel } from '@/components/artifacts/node-card-panel'
import { PathPanel } from '@/components/artifacts/path-panel'
import { SuccessorsPanel } from '@/components/artifacts/successors-panel'
import { TagWorkbench } from '@/components/artifacts/tag-workbench'
import { ExportSlot } from '@/components/export-menu'
import { TabList } from '@/components/tab-list'
import { artifacts, domKey, useArtifacts, type Artifact } from '@/lib/artifacts'

function Dispatch({ artifact }: { artifact: Artifact }) {
  switch (artifact.kind) {
    case 'map':
      return <MapPanel artifact={artifact} />
    case 'successors':
      return <SuccessorsPanel artifact={artifact} direction="after" />
    case 'predecessors':
      return <SuccessorsPanel artifact={artifact} direction="before" />
    case 'path':
      return <PathPanel artifact={artifact} />
    case 'discover':
      return <DiscoverPanel artifact={artifact} />
    case 'node':
      return <NodeCardPanel artifact={artifact} />
    case 'tag':
      return <TagWorkbench artifact={artifact} />
  }
}

/**
 * The canvas: one bar with a tab per open artifact, and the active one's panel. Reads the store
 * directly (`useArtifacts`); `start` and `end` are the shell's buttons at the two ends of the bar.
 * `data-canvas-root` is what `takeCanvasFocus` (workspace.tsx) looks for.
 */
export function ArtifactPanel({ start, end }: { start?: ReactNode; end?: ReactNode }) {
  const { open, active, activeId } = useArtifacts()
  const key = activeId ? domKey(activeId) : ''
  // Where the active panel puts its Export menu.
  const [exportSlot, setExportSlot] = useState<HTMLElement | null>(null)

  return (
    <div data-canvas-root tabIndex={-1} className="flex h-full min-h-0 flex-col outline-none">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b bg-background px-2">
        {start}
        {open.length > 0 ? (
          <TabList
            label="Open artifacts"
            idPrefix="artifact"
            tabs={open.map((a) => [a.id, a.title] as const)}
            value={activeId ?? ''}
            onChange={(id) => artifacts.activate(id)}
            onClose={(id) => artifacts.close(id)}
            domKey
            scroll
          />
        ) : <div className="flex-1" />}
        <div ref={setExportSlot} className="flex shrink-0 items-center" />
        {end}
      </div>
      {open.length === 0 ? (
        <p className="m-auto max-w-xs p-6 text-center text-sm text-muted-foreground">
          Nothing open yet. Ask about a job or skill in chat, and its map, path or market list will open here.
        </p>
      ) : (
        <div className="@container min-h-0 flex-1 overflow-auto p-5" role="tabpanel" id={`artifact-panel-${key}`} aria-labelledby={`artifact-tab-${key}`}>
          {active && <div key={active.id} className="fade-in"><ExportSlot value={exportSlot}><Dispatch artifact={active} /></ExportSlot></div>}
        </div>
      )}
    </div>
  )
}
