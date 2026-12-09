import type { Feature } from '@/features'

export function Placeholder({ feature }: { feature: Feature }) {
  return (
    <section className="max-w-2xl">
      <h1 className="text-3xl font-semibold">{feature.title}</h1>
      <p className="mt-3 text-pretty text-base leading-relaxed text-muted-foreground">{feature.blurb}</p>
      <div className="mt-6 rounded-lg border border-dashed bg-card/60 p-4 text-sm">
        <p className="font-medium">Not built yet</p>
        <p className="mt-1 text-muted-foreground">This screen will call {feature.api}. The API client for it is already in place.</p>
      </div>
    </section>
  )
}
