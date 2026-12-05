import { useEffect, useRef, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { domKey as toDomKey } from '@/lib/artifacts'
import { cn } from '@/lib/utils'

interface Props {
  label: string
  idPrefix: string
  tabs: readonly (readonly [id: string, name: string])[]
  value: string
  onChange: (id: string) => void
  /** Closable tabs (the canvas tab strip): renders an × per tab, calling this instead of
   *  `onChange` for it. Closing the active tab is the caller's job (`onChange` is not called for
   *  it); it decides what becomes active next. */
  onClose?: (id: string) => void
  /** Runs ids through `domKey` before using them in HTML ids. Artifact ids contain `:`, which is
   *  not a safe `id` character; plain string ids (suite names, tab names) do not need this. */
  domKey?: boolean
  /** Scrolls the active tab into view when it changes, for a strip that can overflow. */
  scroll?: boolean
}

/** Accessible tabs: one tab stop, arrow keys, Home and End. Panels use `${idPrefix}-panel-${id}`. */
export function TabList({ label, idPrefix, tabs, value, onChange, onClose, domKey, scroll }: Props) {
  const key = (id: string) => (domKey ? toDomKey(id) : id)
  const activeRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (scroll) activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [value, scroll])

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const ids = tabs.map((t) => t[0])
    const i = ids.indexOf(value)
    if (e.key === 'Delete' && onClose) {
      e.preventDefault()
      const list = e.currentTarget
      onClose(value)
      requestAnimationFrame(() => list.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus())
      return
    }
    const next = e.key === 'ArrowRight' ? (i + 1) % ids.length : e.key === 'ArrowLeft' ? (i - 1 + ids.length) % ids.length : e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : -1
    if (next < 0) return
    e.preventDefault()
    onChange(ids[next])
    e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKey}
      className={cn('flex gap-x-4', scroll ? 'min-w-0 flex-1 overflow-x-auto px-1.5 [scrollbar-width:none]' : 'flex-wrap border-b')}
    >
      {tabs.map(([id, name]) => (
        <button
          key={id}
          ref={id === value ? activeRef : undefined}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${key(id)}`}
          aria-selected={id === value}
          aria-controls={`${idPrefix}-panel-${key(id)}`}
          aria-keyshortcuts={onClose ? 'Delete' : undefined}
          tabIndex={id === value ? 0 : -1}
          onClick={() => onChange(id)}
          className={cn(
            'group/tab inline-flex shrink-0 items-center gap-1.5 border-b-2 border-transparent text-[13px] text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2 aria-selected:border-foreground aria-selected:font-medium aria-selected:text-foreground',
            scroll ? 'h-[47px]' : '-mb-px py-1.5',
          )}
        >
          <span className={cn('whitespace-nowrap', scroll && 'max-w-56 truncate')} title={scroll ? name : undefined}>{name}</span>
          {onClose && (
            <span
              aria-hidden
              data-close={name}
              title="Close (Delete)"
              onClick={(e) => { e.stopPropagation(); onClose(id) }}
              className="-mr-1 rounded p-0.5 opacity-0 hover:bg-muted group-hover/tab:opacity-100 group-aria-selected/tab:opacity-100"
            >
              <X className="size-3.5" />
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
