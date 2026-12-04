import { useNavigate } from 'react-router'
import { Brain, LogOut, Settings } from 'lucide-react'
import { setProfile } from '@/api/profile'
import { Avatar, useProfiles } from '@/components/profile-gate'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

/** The header avatar: switch profile, Your memory, Settings. Only when the server has profiles. */
export function ProfileMenu() {
  const { mode, current } = useProfiles()
  const navigate = useNavigate()
  if (mode !== 'local' || !current) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Profile menu, signed in as ${current.display_name}`} className="rounded-full focus-visible:outline-2 focus-visible:outline-ring">
        <Avatar name={current.display_name} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel>{current.display_name}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void navigate('/memory')}><Brain aria-hidden /> Your memory</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate('/settings')}><Settings aria-hidden /> Settings</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setProfile(null)}><LogOut aria-hidden /> Switch profile</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
