import { Link } from 'react-router'
import { features } from '@/features'

export function Home() {
  return (
    <div>
      <h1 className="max-w-2xl text-balance text-4xl font-semibold leading-tight md:text-5xl">
        Find your way between jobs and skills.
      </h1>
      <p className="mt-4 max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
        Talent Angels reads the official skills and occupation maps (ESCO, O*NET, SFIA, BLS and JobTech) and shows where
        you are, what is next to you, and how to get from one job to another. Press Ctrl K to jump anywhere.
      </p>
      <ul className="mt-10 grid gap-3 sm:grid-cols-2">
        {features.filter((f) => f.path !== '/settings').map((f) => (
          <li key={f.path}>
            <Link to={f.path} className="group flex h-full gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-ring">
              <f.icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="block font-heading font-semibold">{f.title}</span>
                <span className="mt-1 line-clamp-3 text-sm text-muted-foreground">{f.blurb}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
