import type { RefObject } from 'react'
import { Paperclip } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** The composer's paperclip: a list to map or tag, or a table to tag. */
export function AttachButton({ inputRef, onPick, disabled }: { inputRef: RefObject<HTMLInputElement | null>; onPick: (file: File) => void; disabled?: boolean }) {
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.csv,.json,.txt"
        data-testid="attach-input"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // the same file can be picked again
          if (file) onPick(file)
        }}
      />
      <Button type="button" variant="ghost" size="icon" aria-label="Attach a file" title="Attach a file: .xlsx, .csv, .json or .txt" disabled={disabled} onClick={() => inputRef.current?.click()} className="text-muted-foreground">
        <Paperclip aria-hidden />
      </Button>
    </>
  )
}
