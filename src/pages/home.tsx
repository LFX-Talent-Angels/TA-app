import { Link } from 'react-router'
import { ClipboardList, GitFork, MessageSquare, Route, Search, Tags, Waypoints, type LucideIcon } from 'lucide-react'

const q = (path: string, params: Record<string, string>) => `${path}?${new URLSearchParams(params)}`

const taxonomies = [
  { name: 'ESCO', line: 'European skills and occupations: the widest web of jobs, skills and the links between them.' },
  { name: 'O*NET', line: 'US occupations with their tasks, tools and software.' },
  { name: 'SFIA', line: 'IT skills with levels of responsibility. Its structure only, not its licensed text.' },
  { name: 'BLS', line: 'US pay and outlook: median wage, projected growth and yearly openings.' },
  { name: 'JobTech', line: 'The Swedish job market, with its own occupation names.' },
]

const entries: { icon: LucideIcon; title: string; action: string; to: string; blurb: string }[] = [
  { icon: MessageSquare, title: 'Chat', action: 'Compare web developer and software developer', to: q('/chat', { q: 'compare web developer and software developer in ESCO' }), blurb: 'Ask in plain words. Every answer names the nodes it came from.' },
  { icon: Search, title: 'Search', action: 'Find a chef in every taxonomy', to: q('/search', { q: 'chef' }), blurb: 'One name, five taxonomies, and a card with the published facts.' },
  { icon: Waypoints, title: 'Map', action: 'Map object-oriented programming', to: q('/map', { start: 'object-oriented programming' }), blurb: 'See what surrounds a skill or job, and expand it node by node.' },
  { icon: Route, title: 'Path', action: 'Data analyst to data scientist', to: q('/path', { from: 'data analyst', to: 'data scientist' }), blurb: 'The skill gap, the routes between two jobs and a learning order.' },
  { icon: GitFork, title: 'What comes next', action: 'What follows marketing principles', to: q('/next', { skill: 'marketing principles' }), blurb: 'What a skill leads to, with the taxonomy’s word kept apart from ours.' },
  { icon: ClipboardList, title: 'Market list', action: 'Your market list', to: q('/market', { example: '1' }), blurb: 'Paste the roles and skills your market asks for and see how they connect.' },
  { icon: Tags, title: 'Tagging', action: 'Tag a curriculum', to: '/tagging', blurb: 'Run a batch over documents and follow its progress.' },
]

const ways = [
  ['This app', 'Everything on this site.'],
  ['Chat in the terminal', 'The same assistant from the command line.'],
  ['HTTP API', 'The /v1 endpoints these screens call.'],
  ['MCP', 'The capabilities as tools for other AI assistants.'],
]

export function Home() {
  return (
    <div className="space-y-16">
      <section className="relative">
        <svg viewBox="0 0 320 200" aria-hidden className="pointer-events-none absolute -right-4 top-0 hidden h-48 w-80 text-primary/25 lg:block" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M10 180 C 90 190, 80 80, 160 100 S 250 30, 305 20" strokeDasharray="3 8" strokeLinecap="round" />
          <circle cx="10" cy="180" r="6" /><circle cx="160" cy="100" r="5" /><circle cx="305" cy="20" r="8" className="fill-beacon stroke-beacon" />
        </svg>
        <h1 className="max-w-2xl text-balance text-4xl font-semibold leading-tight md:text-5xl">Find your way between jobs and skills.</h1>
        <p className="mt-4 max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
          Talent Angels reads the official skills and occupation maps and shows you where you are, what is next to you, and how to get from one job to another.
        </p>
        <p className="mt-3 text-sm text-muted-foreground">Press <kbd className="rounded border bg-muted px-1.5">Ctrl</kbd> <kbd className="rounded border bg-muted px-1.5">K</kbd> to search or jump anywhere.</p>
      </section>

      <section aria-labelledby="try" className="space-y-4">
        <h2 id="try" className="text-2xl font-semibold">Start with an example</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((e) => (
            <li key={e.title}>
              <Link to={e.to} className="flex h-full flex-col gap-2 rounded-lg border bg-card p-4 transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-ring">
                <span className="flex items-center gap-2 text-sm text-muted-foreground"><e.icon className="size-4 text-primary" aria-hidden />{e.title}</span>
                <span className="font-heading text-lg font-semibold leading-snug">{e.action}</span>
                <span className="text-sm text-muted-foreground">{e.blurb}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="engine" className="grid gap-8 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 id="engine" className="text-2xl font-semibold">One engine, five taxonomies</h2>
          <p className="mt-3 max-w-md text-pretty text-muted-foreground">Each taxonomy knows something the others do not. Talent Angels asks all of them, and keeps their answers apart.</p>
        </div>
        <ul className="divide-y rounded-lg border bg-card">
          {taxonomies.map((t) => (
            <li key={t.name} className="flex gap-4 px-4 py-3">
              <span className="w-16 shrink-0 font-heading font-semibold text-primary">{t.name}</span>
              <span className="text-sm">{t.line}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="cited" className="rounded-lg border-l-4 border-beacon bg-card p-6">
        <h2 id="cited" className="text-2xl font-semibold">Every fact is cited. Talent Angels never guesses.</h2>
        <p className="mt-3 max-w-2xl text-pretty leading-relaxed text-muted-foreground">
          What you see as a fact comes from a taxonomy and carries its source. Text the model writes is labelled as the model’s. When a name matches several records, you are asked which one you mean.
        </p>
      </section>

      <section aria-labelledby="ways" className="space-y-3">
        <h2 id="ways" className="text-2xl font-semibold">Ways to use Talent Angels</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ways.map(([t, d]) => (
            <li key={t} className="rounded-lg border bg-card p-3"><p className="font-medium">{t}</p><p className="mt-1 text-sm text-muted-foreground">{d}</p></li>
          ))}
        </ul>
      </section>
    </div>
  )
}
