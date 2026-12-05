import { DiscoverPanel } from '@/components/artifacts/discover-panel'
import { MapPanel } from '@/components/artifacts/map-panel'
import { NodeCardPanel } from '@/components/artifacts/node-card-panel'
import { PathPanel } from '@/components/artifacts/path-panel'
import { SuccessorsPanel } from '@/components/artifacts/successors-panel'
import { TabList } from '@/components/tab-list'
import { artifacts, domKey, useArtifacts, type Artifact } from '@/lib/artifacts'

function Dispatch({ artifact }: { artifact: Artifact }) {
  switch (artifact.kind) {
    case 'map':
      return <MapPanel artifact={artifact} />
    case 'successors':
      return <SuccessorsPanel artifact={artifact} />
    case 'path':
      return <PathPanel artifact={artifact} />
    case 'discover':
      return <DiscoverPanel artifact={artifact} />
    case 'node':
      return <NodeCardPanel artifact={artifact} />
  }
}

/**
 * The canvas: a tab strip of every open artifact, and the active one's panel. Reads the store
 * directly (`useArtifacts`), so it needs no props; a future app-shell just mounts it where the
 * canvas goes. `data-canvas-root` is what `takeCanvasFocus` (workspace.tsx) looks for.
 */
export function ArtifactPanel() {
  const { open, active, activeId } = useArtifacts()

  if (open.length === 0) {
    return (
      <div data-canvas-root tabIndex={-1} className="flex h-full items-center justify-center p-6 outline-none">
        <p className="max-w-xs text-center text-sm text-muted-foreground">
          Nothing open yet. Ask about a job or skill in chat, and its map, path or market list will open here.
        </p>
      </div>
    )
  }

  const key = activeId ? domKey(activeId) : ''
  return (
    <div data-canvas-root tabIndex={-1} className="flex h-full flex-col gap-3 p-3 outline-none">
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
      <div className="@container min-h-0 flex-1 overflow-auto" role="tabpanel" id={`artifact-panel-${key}`} aria-labelledby={`artifact-tab-${key}`}>
        {active && <div key={active.id} className="fade-in"><Dispatch artifact={active} /></div>}
      </div>
    </div>
  )
}
