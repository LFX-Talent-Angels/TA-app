import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { Menu, Moon, Sun, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CommandPalette } from '@/components/command-palette'
import { HealthChip } from '@/components/health-chip'
import { ProfileMenu } from '@/components/profile-menu'
import { features, home } from '@/features'
import { HealthProvider } from '@/hooks/use-health'
import { useTheme } from '@/hooks/use-theme'
import { cn } from '@/lib/utils'

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Screens" className="flex flex-col gap-0.5">
      {[home, ...features].map((f) => (
        <NavLink
          key={f.path}
          to={f.path}
          end={f.path === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 outline-offset-2 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-sidebar-ring',
              isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
            )
          }
        >
          {({ isActive }) => (
            <>
              <f.icon className={cn('size-4', isActive && 'text-sidebar-primary')} aria-hidden />
              {f.title}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-3">
      <svg viewBox="0 0 24 24" className="size-6 text-sidebar-primary" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="5" cy="18" r="2" />
        <circle cx="19" cy="6" r="2" fill="currentColor" />
        <path d="M7 18c6 0 3-12 10-12" strokeLinecap="round" strokeDasharray="2 3" />
      </svg>
      <span className="font-heading text-lg font-semibold tracking-tight text-sidebar-foreground">Talent Angels</span>
    </div>
  )
}

export function AppShell() {
  const { theme, toggle } = useTheme()
  const [open, setOpen] = useState(false)

  return (
    <HealthProvider>
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to main content</a>
      <div className="flex min-h-svh">
        <aside className="hidden w-60 shrink-0 bg-sidebar md:block">
          <div className="sticky top-0 flex h-svh flex-col gap-6 py-5">
            <Brand />
            <Nav />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/90 px-4 py-2.5 backdrop-blur md:px-6">
            <Button variant="ghost" size="icon" className="md:hidden" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
              {open ? <X /> : <Menu />}
            </Button>
            <CommandPalette />
            <div className="ml-auto flex min-w-0 items-center gap-2">
              <HealthChip />
              <ProfileMenu />
              <Button variant="ghost" size="icon" onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
                {theme === 'dark' ? <Sun /> : <Moon />}
              </Button>
            </div>
          </header>

          {open && (
            <div id="mobile-nav" className="bg-sidebar px-2 py-3 md:hidden">
              <Nav onNavigate={() => setOpen(false)} />
            </div>
          )}

          <main id="main" tabIndex={-1} className="relative flex-1">
            <div className="chart-paper pointer-events-none absolute inset-x-0 top-0 h-80" aria-hidden />
            <div className="relative mx-auto w-full max-w-5xl px-4 py-8 md:px-8">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </HealthProvider>
  )
}
