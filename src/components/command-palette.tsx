import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Command as CommandIcon, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { features, home } from '@/features'

/** Ctrl/Cmd K. For now it only navigates between features; node search arrives with Search. */
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()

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

  const go = (path: string) => {
    setOpen(false)
    void navigate(path)
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-label="Open command palette" className="gap-2 text-muted-foreground">
        <Search className="size-4" aria-hidden />
        <span className="hidden sm:inline">Search or jump to</span>
        <kbd className="hidden items-center gap-0.5 rounded border bg-muted px-1.5 text-[11px] sm:flex">
          <CommandIcon className="size-3" aria-hidden />K
        </kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Jump to" description="Type to find a screen">
        <Command>
        <CommandInput placeholder="Where to?" aria-label="Find a screen" />
        <CommandList>
          <CommandEmpty>No screen matches that.</CommandEmpty>
          <CommandGroup heading="Screens">
            {[home, ...features].map((f) => (
              <CommandItem key={f.path} value={f.title} onSelect={() => go(f.path)}>
                <f.icon aria-hidden />
                {f.title}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
