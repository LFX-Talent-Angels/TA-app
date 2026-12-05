import { useNavigate } from 'react-router'
import { Brain, LogOut, Settings, Tags } from 'lucide-react'
import { setProfile } from '@/api/profile'
import { Avatar, useProfiles } from '@/components/profile-gate'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useWorkspace } from '@/components/workspace'
import { RAIL_ITEM } from '@/lib/utils'

/** The bottom of the rail: Your memory, Taxonomies and Settings. */
export function ProfileMenu() {
  const { mode, current } = useProfiles()
  const { openTaxonomies } = useWorkspace()
  const navigate = useNavigate()
  const local = mode === 'local' && current !== null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={local ? `Profile menu, signed in as ${current.display_name}` : 'Menu'} className={RAIL_ITEM}>
        {local ? <Avatar name={current.display_name} className="size-6 text-xs" /> : <Settings className="size-4 shrink-0" aria-hidden />}
        <span className="min-w-0 flex-1 truncate max-xl:sr-only">{local ? current.display_name : 'Menu'}</span>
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
