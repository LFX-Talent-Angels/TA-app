// The one Export menu of a canvas tab. The active panel renders it with its own formats, and it
// appears in the tab row (the slot ArtifactPanel provides).
import { createContext, use, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download } from 'lucide-react'
import { ApiError } from '@/api/errors'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { ExportItem } from '@/lib/export'

export const ExportSlot = createContext<HTMLElement | null>(null)

/** Built when the menu opens, so it sees what is on screen then. */
function Items({ items, say }: { items: () => ExportItem[]; say: (text: string) => void }) {
  return items().map((item) => (
    <DropdownMenuItem
      key={item.label}
      disabled={!!item.off}
      className="flex-col items-start gap-0 px-2 py-1.5"
      onSelect={async () => {
        try {
          say('Preparing…') // a workbook can take as long as the run itself
          await item.run()
          say(item.done ?? '')
        } catch (e) {
          console.error(e)
          say(e instanceof ApiError ? e.message : 'That did not work. Try another format.')
        }
      }}
    >
      {item.label}
      {item.off && <span className="text-xs">{item.off}</span>}
      {item.notes?.map((n) => <span key={n} className="break-words text-xs text-muted-foreground">{n}</span>)}
    </DropdownMenuItem>
  ))
}

export function ExportMenu({ items }: { items: () => ExportItem[] }) {
  const slot = use(ExportSlot)
  const [said, setSaid] = useState('')
  if (!slot) return null
  const say = (text: string) => {
    setSaid(text)
    if (text && text !== 'Preparing…') setTimeout(() => setSaid(''), 4000)
  }
  return createPortal(
    <>
      <span role="status" className="text-xs text-muted-foreground">{said}</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="text-muted-foreground"><Download aria-hidden /> Export</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <Items items={items} say={say} />
        </DropdownMenuContent>
      </DropdownMenu>
    </>,
    slot,
  )
}
