import type { ReactNode } from 'react'

import { SECTION_TITLE_CLASSES } from '../editor-classes'

interface PanelSectionProps {
  title: string
  action?: ReactNode
  children: ReactNode
}

export function PanelSection(props: PanelSectionProps) {
  return (
    <section className="group/section flex flex-col gap-1.5 border-b border-line p-3 pt-2 last:border-b-0">
      <div className="flex min-h-7 items-center justify-between">
        <h3 className={SECTION_TITLE_CLASSES}>{props.title}</h3>
        {props.action}
      </div>
      {props.children}
    </section>
  )
}
