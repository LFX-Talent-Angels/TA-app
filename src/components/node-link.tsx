import { createContext, use, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useWorkspace } from '@/components/workspace'
import { artifacts } from '@/lib/artifacts'
import { nodeHref } from '@/lib/suites'

const InCanvas = createContext(false)

/** Marks a surface that has the canvas beside it (the canvas itself and the conversation).
 *  `NodeLink` under it opens a card tab; elsewhere it navigates to the /node page. */
export function CanvasScope({ children }: { children: ReactNode }) {
  return <InCanvas value={true}>{children}</InCanvas>
}

export const useInCanvas = (): boolean => use(InCanvas)

interface Props {
  id: string
  /** Used as the new tab's title when opened in the canvas; ignored outside it. */
  label?: string
  className?: string
  children?: ReactNode
  'aria-label'?: string
}

/**
 * A link to a node. Inside the canvas it opens (or reuses) that node's card as a tab, same
 * conversation, no navigation. Outside it, it is a plain route link to /node/:id.
 */
export function NodeLink({ id, label, className, children, ...rest }: Props) {
  const inCanvas = useInCanvas()
  const { openCanvas } = useWorkspace()
  if (inCanvas) {
    return (
      <button type="button" className={className} {...rest} onClick={() => { artifacts.openNode(id, label ?? id); openCanvas({ focus: true }) }}>
        {children}
      </button>
    )
  }
  return (
    <Link to={nodeHref(id)} className={className} {...rest}>
      {children}
    </Link>
  )
}
