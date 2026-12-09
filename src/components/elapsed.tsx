import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

/** A progress line with a seconds counter, for calls that take a while. */
export function Elapsed({ label, hint }: { label: string; hint?: string }) {
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
      {label} {secs} s{hint && secs >= 3 ? `. ${hint}` : ''}
    </p>
  )
}
