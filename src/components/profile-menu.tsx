import { useNavigate } from 'react-router'
import { Brain, LogOut, Moon, Settings, Sun, Tags } from 'lucide-react'
import { setProfile } from '@/api/profile'
import { Avatar, useProfiles } from '@/components/profile-gate'
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useWorkspace } from '@/components/workspace'
import { useTheme } from '@/hooks/use-theme'

/** The bottom of the rail: Your memory, Taxonomies, Settings and the theme. */
export function ProfileMenu() {
  const { mode, current } = useProfiles()
  const { theme, toggle } = useTheme()
  const { openTaxonomies } = useWorkspace()
  const navigate = useNavigate()
  const local = mode === 'local' && current !== null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={local ? `Profile menu, signed in as ${current.display_name}` : 'Menu'}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1.5 text-left text-sm hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring"
      >
        {local ? (
          <Avatar name={current.display_name} />
        ) : (
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-sidebar-border">
            <Settings className="size-4" aria-hidden />
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">{local ? current.display_name : 'Menu'}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="min-w-56">
        {local && (
          <>
            <DropdownMenuLabel>{current.display_name}</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => void navigate('/memory')}><Brain aria-hidden /> Your memory</DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem onSelect={openTaxonomies}><Tags aria-hidden /> Taxonomies</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate('/settings')}><Settings aria-hidden /> Settings</DropdownMenuItem>
        <DropdownMenuCheckboxItem checked={theme === 'dark'} onCheckedChange={() => toggle()}>
          {theme === 'dark' ? <Moon aria-hidden /> : <Sun aria-hidden />} Dark theme
        </DropdownMenuCheckboxItem>
        {local && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setProfile(null)}><LogOut aria-hidden /> Switch profile</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
