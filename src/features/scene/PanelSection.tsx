import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

interface PanelSectionProps {
  title: string

  /** Tiles sit in a grid. Everything else stacks. */
  layout?: 'tiles' | 'rows'
  action?: ReactNode
  children: ReactNode
}

export function PanelSection(props: PanelSectionProps) {
  const { title, layout = 'tiles', action, children } = props

  return (
    <section className="border-b border-line p-3 last:border-b-0">
      <div className="mb-1.5 flex min-h-7 items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-fg">{title}</h3>
        {action}
      </div>
      <div
        className={cn(
          layout === 'tiles' && 'grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-2',
        )}
      >
        {children}
      </div>
    </section>
  )
}
