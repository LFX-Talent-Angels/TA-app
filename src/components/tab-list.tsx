import type { KeyboardEvent } from 'react'

interface Props {
  label: string
  idPrefix: string
  tabs: readonly (readonly [id: string, name: string])[]
  value: string
  onChange: (id: string) => void
}

/** Accessible tabs: one tab stop, arrow keys, Home and End. Panels use `${idPrefix}-panel-${id}`. */
export function TabList({ label, idPrefix, tabs, value, onChange }: Props) {
  function key(e: KeyboardEvent<HTMLDivElement>) {
    const ids = tabs.map((t) => t[0])
    const i = ids.indexOf(value)
    const next = e.key === 'ArrowRight' ? (i + 1) % ids.length : e.key === 'ArrowLeft' ? (i - 1 + ids.length) % ids.length : e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : -1
    if (next < 0) return
    e.preventDefault()
    onChange(ids[next])
    e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus()
  }
  return (
    <div role="tablist" aria-label={label} onKeyDown={key} className="flex flex-wrap gap-1.5">
      {tabs.map(([id, name]) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${id}`}
          aria-selected={id === value}
          aria-controls={`${idPrefix}-panel-${id}`}
          tabIndex={id === value ? 0 : -1}
          onClick={() => onChange(id)}
          className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-selected:border-primary aria-selected:bg-primary aria-selected:text-primary-foreground"
        >
          {name}
        </button>
      ))}
    </div>
  )
}
